import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { productInputSchema } from '../../shared/schemas/catalog'
import { storeSettingsSchema } from '../../shared/schemas/admin'
import { orderItems, orders, sessions, users } from '../../server/db/schema'
import { getAdminUser, setUserRoles, setUserStatus } from '../../server/services/admin-user'
import { priceLines } from '../../server/services/cart'
import { getAdminProduct, saveProduct } from '../../server/services/product'
import { assignRole, ensureAdmin, getUserRolesAndPermissions, syncRolesAndPermissions } from '../../server/services/rbac'
import { dashboard, salesReport } from '../../server/services/report'
import { deleteRole, listRoles, saveRole } from '../../server/services/role'
import { createSession } from '../../server/services/session'
import { saveStoreSettings } from '../../server/services/settings'
import { AppError } from '../../server/utils/api'
import { getStoreConfig } from '../../server/utils/store-config'
import { ALL_PERMISSIONS } from '../../shared/utils/permissions'
import { storeConfig } from '../../store.config'
import { setupTestDb, TEST_DATABASE_URL } from './setup'

type TestDb = Awaited<ReturnType<typeof setupTestDb>>

async function expectAppError(promise: Promise<unknown>, code: AppError['code']) {
  const error = await promise.then(() => null, (e: unknown) => e)
  expect(error, `expected AppError ${code}`).toBeInstanceOf(AppError)
  expect((error as AppError).code).toBe(code)
}

describe.skipIf(!TEST_DATABASE_URL)('admin (integration)', () => {
  let t: TestDb

  beforeAll(async () => {
    t = await setupTestDb()
    await syncRolesAndPermissions()
  })
  beforeEach(() => t.reset())
  afterAll(() => t.close())

  let seq = 0
  async function user(createdAt?: Date) {
    const [u] = await t.db.insert(users).values({ phone: `0914000${String(++seq).padStart(4, '0')}`, firstName: 'کاربر', ...(createdAt ? { createdAt } : {}) }).returning()
    await assignRole(u!.id, 'user')
    return u!
  }

  async function paidOrder(opts: { paidAt: Date, total: number, paymentStatus?: 'paid' | 'refund_required', status?: 'paid' | 'cancelled' | 'completed', items: { name: string, quantity: number, unit: number }[] }) {
    const u = await user()
    const [o] = await t.db.insert(orders).values({
      userId: u.id, status: opts.status ?? 'paid', paymentStatus: opts.paymentStatus ?? 'paid', paidAt: opts.paidAt, createdAt: opts.paidAt,
      subtotal: opts.total, shipping: 0, total: opts.total, customerName: 'x', customerPhone: u.phone,
      address: { recipientName: 'x', recipientPhone: u.phone, province: 'x', city: 'x', postalCode: '1234567890', addressLine: 'x' },
    }).returning()
    await t.db.insert(orderItems).values(opts.items.map(i => ({
      orderId: o!.id, productName: i.name, productSlug: i.name, unitPrice: i.unit, originalUnitPrice: i.unit, quantity: i.quantity, lineTotal: i.unit * i.quantity,
    })))
  }

  describe('sales report', () => {
    it('buckets by Tehran day, excludes refunds, fills empty days and ranks best sellers', async () => {
      // 2026-10-02 21:00 UTC is 2026-10-03 00:30 in Tehran → counts on the 3rd.
      await paidOrder({ paidAt: new Date('2026-10-02T21:00:00Z'), total: 3_000_000, items: [{ name: 'کیف', quantity: 2, unit: 1_500_000 }] })
      await paidOrder({ paidAt: new Date('2026-10-01T08:00:00Z'), total: 1_000_000, status: 'completed', items: [{ name: 'جعبه', quantity: 1, unit: 1_000_000 }] })
      await paidOrder({ paidAt: new Date('2026-10-01T09:00:00Z'), total: 1_000_000, items: [{ name: 'کیف', quantity: 1, unit: 1_000_000 }] })
      // Refunded / cancelled-after-payment money is not revenue.
      await paidOrder({ paidAt: new Date('2026-10-01T10:00:00Z'), total: 9_000_000, paymentStatus: 'refund_required', status: 'cancelled', items: [{ name: 'کوله', quantity: 5, unit: 1_800_000 }] })

      const report = await salesReport('2026-10-01', '2026-10-03')
      expect(report.daily).toEqual([
        { date: '2026-10-01', revenue: 2_000_000, orders: 2 },
        { date: '2026-10-02', revenue: 0, orders: 0 },
        { date: '2026-10-03', revenue: 3_000_000, orders: 1 },
      ])
      expect(report.summary).toMatchObject({ revenue: 5_000_000, paidOrders: 3, averageOrderValue: 1_666_667, itemsSold: 4, completed: 1, cancelled: 1, ordersCreated: 4 })
      expect(report.bestSellers.map(b => [b.name, b.quantity])).toEqual([['کیف', 3], ['جعبه', 1]])

      const oneDay = await salesReport('2026-10-02', '2026-10-02')
      expect(oneDay.summary.revenue).toBe(0)
    })

    it('counts new users in range', async () => {
      await user(new Date('2026-09-15T12:00:00Z'))
      await user(new Date('2026-10-01T12:00:00Z'))
      expect((await salesReport('2026-10-01', '2026-10-31')).summary.newUsers).toBe(1)
    })

    it('only returns dashboard sections the viewer may see', async () => {
      const limited = await dashboard(['admin.access', 'order.view'])
      expect(limited.totals.revenue).toBeNull()
      expect(limited.last30).toBeNull()
      expect(limited.recentOrders).not.toBeNull()
      const full = await dashboard([...ALL_PERMISSIONS])
      expect(full.last30).toHaveLength(30)
      expect(full.lowStock).not.toBeNull()
    })
  })

  describe('user management', () => {
    async function admin(phone: string) {
      await ensureAdmin(phone)
      return (await t.db.query.users.findFirst({ where: (u, { eq }) => eq(u.phone, phone) }))!
    }

    it('blocking signs the user out; admins cannot block themselves or the last admin', async () => {
      const a = await admin('09140009001')
      const u = await user()
      await createSession(u.id)
      await setUserStatus(u.id, 'blocked', a.id)
      expect((await getAdminUser(u.id)).status).toBe('blocked')
      expect(await t.db.select().from(sessions)).toHaveLength(0)

      await expectAppError(setUserStatus(a.id, 'blocked', a.id), 'CONFLICT')
      const b = await admin('09140009002')
      await setUserStatus(a.id, 'blocked', b.id) // fine: b is still an active admin
      await setUserStatus(a.id, 'active', b.id)
    })

    it('keeps the base role and protects the last admin', async () => {
      const a = await admin('09140009003')
      const roles = await listRoles()
      const adminRole = roles.find(r => r.key === 'admin')!
      const u = await user()

      await setUserRoles(u.id, [adminRole.id], a.id)
      expect((await getUserRolesAndPermissions(u.id)).roles.sort()).toEqual(['admin', 'user'])
      await setUserRoles(u.id, [], a.id)
      expect((await getUserRolesAndPermissions(u.id)).roles).toEqual(['user'])

      await expectAppError(setUserRoles(a.id, [], a.id), 'CONFLICT') // own admin role
      const other = await admin('09140009004')
      await setUserRoles(a.id, [], other.id) // allowed: other admin remains
      await expectAppError(setUserRoles(other.id, [], a.id), 'CONFLICT') // last admin
    })
  })

  describe('roles', () => {
    it('custom roles grant exactly their permissions; system roles are locked', async () => {
      const id = await saveRole(null, { name: 'مدیر محصول', permissions: ['admin.access', 'product.manage', 'media.manage'] })
      const u = await user()
      const role = (await listRoles()).find(r => r.id === id)!
      await setUserRoles(u.id, [role.id], u.id)
      expect((await getUserRolesAndPermissions(u.id)).permissions.sort()).toEqual(['admin.access', 'media.manage', 'product.manage'])

      await saveRole(id, { name: 'مدیر محصول', permissions: ['admin.access'] })
      expect((await getUserRolesAndPermissions(u.id)).permissions).toEqual(['admin.access'])

      const adminRole = (await listRoles()).find(r => r.key === 'admin')!
      await expectAppError(saveRole(adminRole.id, { name: 'x', permissions: [] }), 'CONFLICT')
      await expectAppError(deleteRole(adminRole.id), 'CONFLICT')
      await deleteRole(id)
      expect((await getUserRolesAndPermissions(u.id)).roles).toEqual(['user'])
    })
  })

  describe('store settings', () => {
    const base = () => storeSettingsSchema.parse({ ...storeConfig, contact: { ...storeConfig.contact }, social: { ...storeConfig.social } })

    it('rejects a primary color that makes button text unreadable', async () => {
      await expectAppError(saveStoreSettings({ ...base(), theme: { ...storeConfig.theme, primaryColor: '#f4d9dc' } }), 'VALIDATION_ERROR')
    })

    it('applies immediately, including the shipping fee used at checkout', async () => {
      const id = await saveProduct(null, productInputSchema.parse({ name: 'کیف', status: 'published', variants: [{ price: 1_000_000, stock: 5 }] }))
      const variantId = (await getAdminProduct(id)).variants[0]!.id
      expect((await priceLines([{ variantId, quantity: 1 }])).shipping).toBe(storeConfig.shipping.flatFee)

      await saveStoreSettings({ ...base(), name: 'رایماه تست', contact: { phone: '021-12345678', email: 'hi@raymah.ir', address: 'تهران' }, shipping: { flatFee: 500_000, freeOver: null } })
      const config = await getStoreConfig()
      expect(config).toMatchObject({ name: 'رایماه تست', contact: { email: 'hi@raymah.ir' }, shipping: { flatFee: 500_000, freeOver: null } })
      expect(config.locale).toBe('fa-IR') // file-only values are kept
      expect((await priceLines([{ variantId, quantity: 1 }])).shipping).toBe(500_000)
    })
  })
})
