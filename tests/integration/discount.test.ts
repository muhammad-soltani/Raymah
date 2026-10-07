import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { discountCodeInputSchema } from '../../shared/schemas/admin'
import { productInputSchema } from '../../shared/schemas/catalog'
import { discountCodes, orders, settings, users } from '../../server/db/schema'
import { createAddress } from '../../server/services/address'
import { addToCart } from '../../server/services/cart'
import { createDiscountCode, deleteDiscountCode, listDiscountCodes, quoteDiscount, updateDiscountCode } from '../../server/services/discount'
import { changeOrderStatus, createOrder, expireStaleOrders, getUserOrder, handlePaymentCallback } from '../../server/services/order'
import { getAdminProduct, saveProduct } from '../../server/services/product'
import { AppError } from '../../server/utils/api'
import { invalidateStoreConfig } from '../../server/utils/store-config'
import { setupTestDb, TEST_DATABASE_URL } from './setup'

type TestDb = Awaited<ReturnType<typeof setupTestDb>>

async function expectAppError(promise: Promise<unknown>, code: AppError['code'], field?: string) {
  const error = await promise.then(() => null, (e: unknown) => e)
  expect(error, `expected AppError ${code}`).toBeInstanceOf(AppError)
  expect((error as AppError).code).toBe(code)
  if (field) expect((error as AppError).fields).toHaveProperty([field])
  return error as AppError
}

const ADDRESS = {
  title: 'خانه', recipientName: 'سارا احمدی', recipientPhone: '09121234567', province: 'تهران', city: 'تهران',
  postalCode: '1234567890', addressLine: 'خیابان آزادی، کوچه یکم، پلاک ۱۰', isDefault: true,
}

describe.skipIf(!TEST_DATABASE_URL)('discount codes (integration)', () => {
  let t: TestDb
  beforeAll(async () => {
    t = await setupTestDb()
  })
  beforeEach(() => t.reset())
  afterAll(() => t.close())

  let seq = 0
  async function customer() {
    const [user] = await t.db.insert(users).values({ phone: `0913000${String(++seq).padStart(4, '0')}` }).returning()
    return { user: user!, address: await createAddress(user!.id, ADDRESS) }
  }
  async function item(price: number, stock = 10) {
    const id = await saveProduct(null, productInputSchema.parse({ name: `Item ${++seq}`, status: 'published', variants: [{ price, stock }] }))
    return (await getAdminProduct(id)).variants[0]!.id
  }
  const code = (over: Record<string, unknown>) => createDiscountCode(discountCodeInputSchema.parse({ code: 'TEST', type: 'percent', value: 10, ...over }))
  async function buyer(price: number, quantity = 1) {
    const c = await customer()
    await addToCart(c.user.id, await item(price), quantity)
    return c
  }
  const order = (c: Awaited<ReturnType<typeof customer>>, discountCode: string | null) =>
    createOrder(c.user.id, { addressId: c.address.id, paymentMethod: 'fake', note: null, discountCode })

  it('quotes a code against the cart and applies it to the order, items only', async () => {
    await code({ code: 'Ten', type: 'percent', value: 10 })
    const c = await buyer(1_500_000, 2) // 3,000,000 Rial items + 800,000 shipping
    const quote = await quoteDiscount(c.user.id, 'TEN')
    expect(quote).toMatchObject({ code: 'TEN', subtotal: 3_000_000, discount: 300_000, shipping: 800_000, total: 3_500_000 })

    const { orderId } = await order(c, 'ten')
    const placed = await getUserOrder(c.user.id, orderId)
    expect(placed).toMatchObject({ subtotal: 3_000_000, discount: 300_000, discountCode: 'TEN', shipping: 800_000, total: 3_500_000 })
    // The payment asks the gateway for the discounted total.
    const payment = await t.db.query.payments.findFirst({ where: (p, { eq }) => eq(p.orderId, orderId) })
    expect(payment!.amount).toBe(3_500_000)
  })

  it('caps fixed amounts at the item total and judges free shipping after the discount', async () => {
    await code({ code: 'BIG', type: 'fixed', value: 500_000 }) // 500,000 Toman = 5,000,000 Rial
    const c = await buyer(31_000_000) // over the 30,000,000 free-shipping threshold before the discount
    const { orderId } = await order(c, 'BIG')
    const placed = await getUserOrder(c.user.id, orderId)
    expect(placed).toMatchObject({ discount: 5_000_000, shipping: 800_000, total: 26_800_000 })

    await code({ code: 'ALL', type: 'fixed', value: 1_000_000 })
    const d = await buyer(2_000_000)
    const all = await getUserOrder(d.user.id, (await order(d, 'ALL')).orderId)
    // Items free, shipping still paid.
    expect(all).toMatchObject({ discount: 2_000_000, shipping: 800_000, total: 800_000 })
  })

  it('always leaves at least 1,000 Toman to pay, even with free shipping', async () => {
    await t.db.insert(settings).values({ key: 'store', value: { shipping: { flatFee: 0, freeOver: null } } })
    invalidateStoreConfig()
    await code({ code: 'FREE', type: 'percent', value: 100 })
    const c = await buyer(2_000_000)
    expect(await quoteDiscount(c.user.id, 'FREE')).toMatchObject({ discount: 1_990_000, shipping: 0, total: 10_000 })
    const placed = await getUserOrder(c.user.id, (await order(c, 'FREE')).orderId)
    expect(placed).toMatchObject({ discount: 1_990_000, total: 10_000 })
  })

  it('rejects unknown, inactive, not-yet-started, expired and below-minimum codes', async () => {
    const c = await buyer(1_000_000)
    await expectAppError(quoteDiscount(c.user.id, 'NOPE'), 'VALIDATION_ERROR', 'discountCode')
    const off = await code({ code: 'OFF', isActive: false })
    await expectAppError(quoteDiscount(c.user.id, 'OFF'), 'VALIDATION_ERROR')
    await updateDiscountCode(off.id, discountCodeInputSchema.parse({ code: 'OFF', type: 'percent', value: 10, isActive: true }))
    expect((await quoteDiscount(c.user.id, 'OFF')).discount).toBe(100_000)

    await code({ code: 'LATER', startsAt: new Date(Date.now() + 86_400_000).toISOString() })
    await code({ code: 'OLD', endsAt: new Date(Date.now() - 1000).toISOString() })
    await code({ code: 'MIN', minSubtotalToman: 200_000 })
    const later = await expectAppError(quoteDiscount(c.user.id, 'LATER'), 'VALIDATION_ERROR')
    expect(later.message).toContain('هنوز')
    expect((await expectAppError(quoteDiscount(c.user.id, 'OLD'), 'VALIDATION_ERROR')).message).toContain('تمام')
    expect((await expectAppError(quoteDiscount(c.user.id, 'MIN'), 'VALIDATION_ERROR')).message).toContain('۲۰۰٬۰۰۰')
    // The order itself re-checks, whatever the client sends.
    await expectAppError(order(c, 'MIN'), 'VALIDATION_ERROR', 'discountCode')
  })

  it('enforces the per-customer limit and gives a use back when the order fails', async () => {
    await code({ code: 'ONCE', perUserLimit: 1 })
    const c = await buyer(1_000_000)
    const first = await order(c, 'ONCE')
    await addToCart(c.user.id, await item(1_000_000), 1)
    await expectAppError(order(c, 'ONCE'), 'VALIDATION_ERROR', 'discountCode')

    // Payment cancelled at the gateway → order fails → the code can be used again.
    const payment = await t.db.query.payments.findFirst({ where: (p, { eq }) => eq(p.orderId, first.orderId) })
    t.payment.complete(payment!.authority!, false)
    await handlePaymentCallback('fake', { Authority: payment!.authority!, Status: 'NOK' })
    expect((await getUserOrder(c.user.id, first.orderId)).status).toBe('failed')
    expect((await order(c, 'ONCE')).orderId).toBeTruthy()
  })

  it('never lets simultaneous orders exceed the total limit', async () => {
    await code({ code: 'LAST', usageLimit: 1, perUserLimit: null })
    const buyers = await Promise.all([1, 2, 3, 4].map(() => buyer(1_000_000)))
    const results = await Promise.allSettled(buyers.map(b => order(b, 'LAST')))
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    const [listed] = (await listDiscountCodes({ page: 1, perPage: 10 })).data
    expect(listed).toMatchObject({ code: 'LAST', usedCount: 1, totalDiscount: 100_000 })
  })

  it('keeps the use when a paid order is cancelled, releases it for unpaid expiry', async () => {
    await code({ code: 'KEEP', usageLimit: 1, perUserLimit: null })
    const a = await buyer(1_000_000)
    const { orderId } = await order(a, 'KEEP')
    // Expired before payment → released.
    await t.db.update(orders).set({ reservedUntil: new Date(Date.now() - 1000) }).where(eq(orders.id, orderId))
    await expireStaleOrders()
    const b = await buyer(1_000_000)
    const second = await order(b, 'KEEP')

    // Paid, then cancelled by the shop → still counts (the customer got the discount).
    const payment = await t.db.query.payments.findFirst({ where: (p, { eq }) => eq(p.orderId, second.orderId) })
    t.payment.complete(payment!.authority!, true)
    await handlePaymentCallback('fake', { Authority: payment!.authority!, Status: 'OK' })
    await changeOrderStatus(second.orderId, 'cancelled', { note: null, trackingCode: null, by: b.user.id })
    const c = await buyer(1_000_000)
    await expectAppError(order(c, 'KEEP'), 'VALIDATION_ERROR', 'discountCode')
  })

  it('admin: codes are unique case-insensitively; used codes cannot be deleted', async () => {
    const created = await code({ code: 'Unique' })
    await expectAppError(code({ code: 'UNIQUE' }), 'CONFLICT', 'code')
    const c = await buyer(1_000_000)
    await order(c, 'unique')
    await expectAppError(deleteDiscountCode(created.id), 'CONFLICT')
    const unused = await code({ code: 'SPARE' })
    await deleteDiscountCode(unused.id)
    expect(await t.db.query.discountCodes.findFirst({ where: eq(discountCodes.id, unused.id) })).toBeUndefined()
  })

  it('limits wrong guesses per customer', async () => {
    const c = await buyer(1_000_000)
    for (let i = 0; i < 20; i++) await expectAppError(quoteDiscount(c.user.id, `GUESS${i}`), 'VALIDATION_ERROR')
    await expectAppError(quoteDiscount(c.user.id, 'GUESS99'), 'RATE_LIMITED')
  })
})
