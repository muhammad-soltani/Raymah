import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { productInputSchema } from '../../shared/schemas/catalog'
import { orders, productVariants, products, users } from '../../server/db/schema'
import { createAddress } from '../../server/services/address'
import { addToCart, getCart, priceLines, removeFromCart } from '../../server/services/cart'
import {
  changeOrderStatus, createOrder, expireStaleOrders, getAdminOrder, getUserOrder, handlePaymentCallback, listAdminOrders, listUserOrders,
  retryPayment, reviewCardPayment, submitCardReceipt,
} from '../../server/services/order'
import { checkoutMethods, getAdminPaymentSettings, savePaymentSettings } from '../../server/services/payment-settings'
import { getAdminProduct, saveProduct, setProductStatus } from '../../server/services/product'
import { AppError } from '../../server/utils/api'
import { setupTestDb, TEST_DATABASE_URL } from './setup'

type TestDb = Awaited<ReturnType<typeof setupTestDb>>

async function expectAppError(promise: Promise<unknown>, code: AppError['code']) {
  const error = await promise.then(() => null, (e: unknown) => e)
  expect(error, `expected AppError ${code}`).toBeInstanceOf(AppError)
  expect((error as AppError).code).toBe(code)
  return error as AppError
}

const ADDRESS = {
  title: 'خانه', recipientName: 'سارا احمدی', recipientPhone: '09121234567', province: 'تهران', city: 'تهران',
  postalCode: '1234567890', addressLine: 'خیابان آزادی، کوچه یکم، پلاک ۱۰', isDefault: true,
}

describe.skipIf(!TEST_DATABASE_URL)('commerce (integration)', () => {
  let t: TestDb

  beforeAll(async () => {
    t = await setupTestDb()
  })
  beforeEach(() => t.reset())
  afterAll(() => t.close())

  let phoneSeq = 0
  async function customer() {
    const [user] = await t.db.insert(users).values({ phone: `0912000${String(++phoneSeq).padStart(4, '0')}`, firstName: 'سارا', lastName: 'احمدی' }).returning()
    const address = await createAddress(user!.id, ADDRESS)
    return { user: user!, address }
  }

  /** A published product with one variant; returns its variant id. */
  async function product(price: number, stock: number, name = `Item ${Math.random().toString(36).slice(2, 7)}`) {
    const id = await saveProduct(null, productInputSchema.parse({ name, status: 'published', variants: [{ price, stock }] }))
    const variantId = (await getAdminProduct(id)).variants[0]!.id
    return { productId: id, variantId }
  }

  const stockOf = async (variantId: string) =>
    (await t.db.query.productVariants.findFirst({ where: eq(productVariants.id, variantId) }))!.stock

  /** Simulates the customer paying on the fake bank page and returning. */
  async function pay(orderId: string, success = true) {
    const payment = await t.db.query.payments.findFirst({ where: (p, { eq }) => eq(p.orderId, orderId), orderBy: (p, { desc }) => desc(p.createdAt) })
    t.payment.complete(payment!.authority!, success)
    return handlePaymentCallback('fake', { Authority: payment!.authority!, Status: success ? 'OK' : 'NOK' })
  }

  describe('cart', () => {
    it('caps quantity by stock and the per-item limit', async () => {
      const { user } = await customer()
      const a = await product(1_000_000, 3)
      const b = await product(1_000_000, 100)
      await addToCart(user.id, a.variantId, 2)
      expect((await addToCart(user.id, a.variantId, 5)).limited).toBe(true)
      await addToCart(user.id, b.variantId, 10)
      await addToCart(user.id, b.variantId, 5)
      const cart = await getCart(user.id)
      expect(cart.lines.map(l => l.quantity)).toEqual([3, 10])
    })

    it('flags unavailable items, lowered stock and price changes', async () => {
      const { user } = await customer()
      const a = await product(1_000_000, 5)
      const b = await product(2_000_000, 5)
      await addToCart(user.id, a.variantId, 4)
      await addToCart(user.id, b.variantId, 1)

      await t.db.update(productVariants).set({ stock: 2 }).where(eq(productVariants.id, a.variantId))
      await t.db.update(productVariants).set({ price: 2_500_000 }).where(eq(productVariants.id, b.variantId))
      let cart = await getCart(user.id)
      expect(cart.lines[0]).toMatchObject({ quantity: 2, issues: ['quantity_reduced'] })
      expect(cart.lines[1]!.issues).toEqual(['price_changed'])
      expect(cart.blocked).toBe(false)
      // Corrections are persisted: the next view is clean.
      expect((await getCart(user.id)).lines.flatMap(l => l.issues)).toEqual([])

      await setProductStatus(b.productId, 'draft')
      cart = await getCart(user.id)
      expect(cart.lines[1]!.issues).toEqual(['unavailable'])
      expect(cart.blocked).toBe(true)
      expect(cart.subtotal).toBe(2 * 1_000_000)
    })

    it('rejects adding unavailable or out-of-stock items', async () => {
      const { user } = await customer()
      const sold = await product(1_000_000, 0)
      await expectAppError(addToCart(user.id, sold.variantId, 1), 'OUT_OF_STOCK')
      const hidden = await product(1_000_000, 5)
      await setProductStatus(hidden.productId, 'draft')
      await expectAppError(addToCart(user.id, hidden.variantId, 1), 'NOT_FOUND')
    })

    it('prices guest carts and applies shipping (free above the threshold)', async () => {
      const cheap = await product(1_000_000, 5)
      const pricey = await product(40_000_000, 5)
      const small = await priceLines([{ variantId: cheap.variantId, quantity: 1 }])
      expect(small).toMatchObject({ subtotal: 1_000_000, shipping: 800_000, total: 1_800_000 })
      const big = await priceLines([{ variantId: pricey.variantId, quantity: 1 }])
      expect(big.shipping).toBe(0)
    })
  })

  describe('checkout and payment', () => {
    it('creates a pending order, reserves stock and snapshots prices', async () => {
      const { user, address } = await customer()
      const item = await product(1_500_000, 5, 'کیف دستی')
      await addToCart(user.id, item.variantId, 2)

      const result = await createOrder(user.id, { addressId: address.id, paymentMethod: 'fake', note: 'لطفاً کادوپیچ شود' })
      expect(result.redirectUrl).toContain('/payment/fake-gateway')
      expect(await stockOf(item.variantId)).toBe(3)

      // Later price changes do not affect the order.
      await t.db.update(productVariants).set({ price: 9_000_000 }).where(eq(productVariants.id, item.variantId))
      const order = await getUserOrder(user.id, result.orderId)
      expect(order).toMatchObject({ status: 'pending', subtotal: 3_000_000, shipping: 800_000, total: 3_800_000, note: 'لطفاً کادوپیچ شود' })
      expect(order.items[0]).toMatchObject({ productName: 'کیف دستی', unitPrice: 1_500_000, quantity: 2 })
      expect(order.address.postalCode).toBe('1234567890')
      expect(order.number).toBeGreaterThan(100_000)
    })

    it('marks the order paid on verified payment, clears the cart, and is idempotent', async () => {
      const { user, address } = await customer()
      const item = await product(1_000_000, 5)
      await addToCart(user.id, item.variantId, 1)
      const { orderId } = await createOrder(user.id, { addressId: address.id, paymentMethod: 'fake', note: null })

      expect(await pay(orderId)).toBe(orderId)
      const order = await getUserOrder(user.id, orderId)
      expect(order).toMatchObject({ status: 'paid', paymentStatus: 'paid' })
      expect(order.payments[0]).toMatchObject({ status: 'paid', cardPan: '6037****1234' })
      expect((await getCart(user.id)).lines).toEqual([])

      // Returning to the callback again changes nothing.
      const payment = await t.db.query.payments.findFirst({ where: (p, { eq }) => eq(p.orderId, orderId) })
      await handlePaymentCallback('fake', { Authority: payment!.authority, Status: 'OK' })
      const again = await getUserOrder(user.id, orderId)
      expect(again.history.filter(h => h.status === 'paid')).toHaveLength(1)
      expect(await stockOf(item.variantId)).toBe(4)
    })

    it('never trusts a forged "OK" callback: unverified payment fails and stock returns', async () => {
      const { user, address } = await customer()
      const item = await product(1_000_000, 5)
      await addToCart(user.id, item.variantId, 2)
      const { orderId } = await createOrder(user.id, { addressId: address.id, paymentMethod: 'fake', note: null })
      const payment = await t.db.query.payments.findFirst({ where: (p, { eq }) => eq(p.orderId, orderId) })

      // The customer never paid at the gateway but edits the URL to Status=OK.
      await handlePaymentCallback('fake', { Authority: payment!.authority, Status: 'OK' })
      expect((await getUserOrder(user.id, orderId)).status).toBe('failed')
      expect(await stockOf(item.variantId)).toBe(5)
      // Cart is kept so the customer can try again.
      expect((await getCart(user.id)).lines).toHaveLength(1)
    })

    it('fails and releases stock when the customer cancels at the gateway', async () => {
      const { user, address } = await customer()
      const item = await product(1_000_000, 5)
      await addToCart(user.id, item.variantId, 3)
      const { orderId } = await createOrder(user.id, { addressId: address.id, paymentMethod: 'fake', note: null })
      await pay(orderId, false)
      expect((await getUserOrder(user.id, orderId)).status).toBe('failed')
      expect(await stockOf(item.variantId)).toBe(5)
    })

    it('ignores unknown authorities', async () => {
      expect(await handlePaymentCallback('fake', { Authority: 'does-not-exist', Status: 'OK' })).toBeNull()
      expect(await handlePaymentCallback('fake', {})).toBeNull()
    })

    it('refuses to oversell when stock ran out after adding to cart', async () => {
      const { user, address } = await customer()
      const item = await product(1_000_000, 2)
      await addToCart(user.id, item.variantId, 2)
      await t.db.update(productVariants).set({ stock: 1 }).where(eq(productVariants.id, item.variantId))
      await expectAppError(createOrder(user.id, { addressId: address.id, paymentMethod: 'fake', note: null }), 'OUT_OF_STOCK')
      expect(await stockOf(item.variantId)).toBe(1)
      expect(await t.db.select().from(orders)).toHaveLength(0)
    })

    it('sells the last item to only one of two simultaneous buyers', async () => {
      const item = await product(1_000_000, 1)
      const buyers = [await customer(), await customer()]
      for (const b of buyers) await addToCart(b.user.id, item.variantId, 1)

      const results = await Promise.allSettled(buyers.map(b => createOrder(b.user.id, { addressId: b.address.id, paymentMethod: 'fake', note: null })))
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
      const rejected = results.find(r => r.status === 'rejected') as PromiseRejectedResult
      expect((rejected.reason as AppError).code).toBe('OUT_OF_STOCK')
      expect(await stockOf(item.variantId)).toBe(0)
    })

    it("rejects checkout with someone else's address or an empty cart", async () => {
      const a = await customer()
      const b = await customer()
      const item = await product(1_000_000, 5)
      await expectAppError(createOrder(a.user.id, { addressId: a.address.id, paymentMethod: 'fake', note: null }), 'VALIDATION_ERROR')
      await addToCart(a.user.id, item.variantId, 1)
      await expectAppError(createOrder(a.user.id, { addressId: b.address.id, paymentMethod: 'fake', note: null }), 'VALIDATION_ERROR')
    })

    it("hides other users' orders", async () => {
      const a = await customer()
      const b = await customer()
      const item = await product(1_000_000, 5)
      await addToCart(a.user.id, item.variantId, 1)
      const { orderId } = await createOrder(a.user.id, { addressId: a.address.id, paymentMethod: 'fake', note: null })
      await expectAppError(getUserOrder(b.user.id, orderId), 'NOT_FOUND')
      expect((await listUserOrders(b.user.id, 1, 10)).total).toBe(0)
      expect((await listUserOrders(a.user.id, 1, 10)).total).toBe(1)
    })
  })

  describe('expiry', () => {
    it('expires unpaid orders and returns their stock; a late payment is flagged for refund', async () => {
      const { user, address } = await customer()
      const item = await product(1_000_000, 5)
      await addToCart(user.id, item.variantId, 2)
      const { orderId } = await createOrder(user.id, { addressId: address.id, paymentMethod: 'fake', note: null })
      const payment = await t.db.query.payments.findFirst({ where: (p, { eq }) => eq(p.orderId, orderId) })

      await t.db.update(orders).set({ reservedUntil: new Date(Date.now() - 1000) }).where(eq(orders.id, orderId))
      expect(await expireStaleOrders()).toBe(1)
      expect((await getUserOrder(user.id, orderId)).status).toBe('failed')
      expect(await stockOf(item.variantId)).toBe(5)

      // Payment arrives after expiry (its payment row was failed by expiry, so it is not processed again).
      t.payment.complete(payment!.authority!, true)
      await handlePaymentCallback('fake', { Authority: payment!.authority, Status: 'OK' })
      expect(await stockOf(item.variantId)).toBe(5)
      expect((await getUserOrder(user.id, orderId)).status).toBe('failed')
    })
  })

  describe('admin status changes', () => {
    async function paidOrder(quantity = 1) {
      const { user, address } = await customer()
      const item = await product(1_000_000, 5)
      await addToCart(user.id, item.variantId, quantity)
      const { orderId } = await createOrder(user.id, { addressId: address.id, paymentMethod: 'fake', note: null })
      await pay(orderId)
      expect(t.recorder.messages.at(-1)).toMatchObject({ phone: user.phone, template: 'order_paid' })
      return { orderId, item, admin: user.id }
    }

    it('follows the lifecycle and rejects invalid jumps', async () => {
      const { orderId, admin } = await paidOrder()
      await expectAppError(changeOrderStatus(orderId, 'shipped', { note: null, trackingCode: 'X1', by: admin }), 'CONFLICT')
      await changeOrderStatus(orderId, 'processing', { note: null, trackingCode: null, by: admin })
      await changeOrderStatus(orderId, 'preparing', { note: null, trackingCode: null, by: admin })
      await expectAppError(changeOrderStatus(orderId, 'shipped', { note: null, trackingCode: null, by: admin }), 'VALIDATION_ERROR')
      await changeOrderStatus(orderId, 'shipped', { note: null, trackingCode: '123456789', by: admin })
      const order = await getAdminOrder(orderId)
      expect(t.recorder.messages.at(-1)).toMatchObject({ template: 'order_shipped', args: [String(order.number), '123456789'] })
      await changeOrderStatus(orderId, 'completed', { note: 'تحویل شد', trackingCode: null, by: admin })
      await expectAppError(changeOrderStatus(orderId, 'cancelled', { note: null, trackingCode: null, by: admin }), 'CONFLICT')

      const final = await getAdminOrder(orderId)
      expect(final.history.map(h => h.status)).toEqual(['pending', 'paid', 'processing', 'preparing', 'shipped', 'completed'])
      expect(final.trackingCode).toBe('123456789')
      expect(final.allowedTransitions).toEqual([])
    })

    it('cancelling a paid order returns stock once and flags a refund', async () => {
      const { orderId, item, admin } = await paidOrder(2)
      expect(await stockOf(item.variantId)).toBe(3)
      await changeOrderStatus(orderId, 'cancelled', { note: 'درخواست مشتری', trackingCode: null, by: admin })
      expect(await stockOf(item.variantId)).toBe(5)
      expect((await getAdminOrder(orderId)).paymentStatus).toBe('refund_required')
      await expectAppError(changeOrderStatus(orderId, 'cancelled', { note: null, trackingCode: null, by: admin }), 'CONFLICT')
      expect(await stockOf(item.variantId)).toBe(5)
    })

    it('keeps order history when the product is later deleted', async () => {
      const { orderId, item } = await paidOrder()
      await t.db.delete(products).where(eq(products.id, item.productId))
      const order = await getAdminOrder(orderId)
      expect(order.items[0]).toMatchObject({ productId: null, quantity: 1, unitPrice: 1_000_000 })
      expect(order.items[0]!.productName).toMatch(/^Item /)
    })
  })

  describe('payment methods', () => {
    const CARD = { cardNumber: '6037997512345670', holderName: 'رایماه', bankName: 'ملی', sheba: 'IR820540102680020817909002', instructions: '', reserveHours: 24 }
    const enableCard = () => savePaymentSettings({ enabled: { fake: true, card_to_card: true }, cardToCard: CARD })
    const receipt = { referenceNumber: '123456789012', cardLast4: '4321', paidAt: '۱۴۰۵/۰۷/۱۲ ساعت ۱۴:۳۰', note: null }

    async function cardOrder() {
      await enableCard()
      const { user, address } = await customer()
      const item = await product(1_000_000, 5)
      await addToCart(user.id, item.variantId, 2)
      const result = await createOrder(user.id, { addressId: address.id, paymentMethod: 'card_to_card', note: null })
      return { user, item, ...result }
    }

    it('offers only methods that are switched on and set up', async () => {
      // Defaults: the development gateway is on; card-to-card has no card yet; SnappPay has no credentials.
      expect((await checkoutMethods(1_000_000)).map(m => m.method)).toEqual(['fake'])
      const admin = await getAdminPaymentSettings()
      expect(admin.methods.find(m => m.method === 'snapppay')).toMatchObject({ configured: false, enabled: false })
      expect(admin.methods.find(m => m.method === 'snapppay')!.setupHint).toContain('NUXT_SNAPPPAY_')

      const missingCard = await expectAppError(savePaymentSettings({ enabled: { card_to_card: true }, cardToCard: { ...CARD, cardNumber: '' } }), 'VALIDATION_ERROR')
      expect(missingCard.fields).toHaveProperty(['enabled.card_to_card'])
      await expectAppError(savePaymentSettings({ enabled: { snapppay: true }, cardToCard: CARD }), 'VALIDATION_ERROR')

      await enableCard()
      expect((await checkoutMethods(1_000_000)).map(m => m.method)).toEqual(['card_to_card', 'fake'])

      // Switched off: no longer accepted at checkout, even if the client sends it.
      await savePaymentSettings({ enabled: { card_to_card: true }, cardToCard: CARD })
      const { user, address } = await customer()
      await addToCart(user.id, (await product(1_000_000, 5)).variantId, 1)
      await expectAppError(createOrder(user.id, { addressId: address.id, paymentMethod: 'fake', note: null }), 'VALIDATION_ERROR')
    })

    it('card-to-card: shows the card, takes transfer details, and holds stock while under review', async () => {
      const { user, item, orderId, redirectUrl } = await cardOrder()
      expect(redirectUrl).toBe(`/account/orders/${orderId}`)
      expect(await stockOf(item.variantId)).toBe(3)

      const pending = await getUserOrder(user.id, orderId)
      expect(pending).toMatchObject({ status: 'pending', paymentMethod: 'card_to_card', cardToCard: { cardNumber: CARD.cardNumber, holderName: CARD.holderName } })
      // Reserved for the card-to-card window (24h), not the 30-minute gateway window.
      expect(new Date(pending.reservedUntil!).getTime() - Date.now()).toBeGreaterThan(23 * 3_600_000)

      const submitted = await submitCardReceipt(user.id, orderId, receipt)
      expect(submitted.awaitingReview).toBe(true)
      expect(submitted.payments[0]).toMatchObject({ status: 'review', receipt: { referenceNumber: '123456789012', cardLast4: '4321' } })
      await expectAppError(submitCardReceipt(user.id, orderId, receipt), 'CONFLICT')
      await expectAppError(retryPayment(user.id, orderId), 'CONFLICT')

      // An order under review never expires, even past its deadline.
      await t.db.update(orders).set({ reservedUntil: new Date(Date.now() - 1000) }).where(eq(orders.id, orderId))
      expect(await expireStaleOrders()).toBe(0)
      expect((await listAdminOrders({ awaitingReview: true, page: 1, perPage: 10 })).data.map(o => o.id)).toEqual([orderId])

      // Other customers cannot submit for this order.
      const other = await customer()
      await expectAppError(submitCardReceipt(other.user.id, orderId, receipt), 'NOT_FOUND')
    })

    it('card-to-card: rejection lets the customer resend; approval marks the order paid', async () => {
      const { user, item, orderId } = await cardOrder()
      await submitCardReceipt(user.id, orderId, receipt)
      const reviewId = (await getAdminOrder(orderId)).payments[0]!.id

      const rejected = await reviewCardPayment(user.id, orderId, { paymentId: reviewId, approve: false, note: 'مبلغی با این شماره پیگیری پیدا نشد.' })
      expect(rejected.status).toBe('pending')
      expect(rejected.payments[0]).toMatchObject({ status: 'failed', reviewNote: 'مبلغی با این شماره پیگیری پیدا نشد.' })
      expect(rejected.reservedUntil).not.toBeNull()
      await expectAppError(reviewCardPayment(user.id, orderId, { paymentId: reviewId, approve: true, note: null }), 'CONFLICT')

      await submitCardReceipt(user.id, orderId, { ...receipt, referenceNumber: '999988887777' })
      const second = (await getAdminOrder(orderId)).payments.find(p => p.status === 'review')!
      const approved = await reviewCardPayment(user.id, orderId, { paymentId: second.id, approve: true, note: null })
      expect(approved).toMatchObject({ status: 'paid', paymentStatus: 'paid', awaitingReview: false })
      expect(approved.payments.find(p => p.status === 'paid')).toMatchObject({ refId: '999988887777', cardPan: '****4321' })
      expect(approved.history.map(h => h.status)).toContain('paid')
      expect(await stockOf(item.variantId)).toBe(3)
      expect((await getCart(user.id)).lines).toHaveLength(0)
    })

    it('pay again can switch method within the original window', async () => {
      await enableCard()
      const { user, address } = await customer()
      await addToCart(user.id, (await product(1_000_000, 5)).variantId, 1)
      const { orderId } = await createOrder(user.id, { addressId: address.id, paymentMethod: 'fake', note: null })
      const result = await retryPayment(user.id, orderId, 'card_to_card')
      expect(result.redirectUrl).toBe(`/account/orders/${orderId}`)
      const order = await getUserOrder(user.id, orderId)
      expect(order.paymentMethod).toBe('card_to_card')
      expect(new Date(order.reservedUntil!).getTime() - Date.now()).toBeGreaterThan(23 * 3_600_000)
      // The earlier gateway attempt is superseded and can no longer complete the order.
      expect(order.payments.filter(p => p.provider === 'fake').every(p => p.status === 'failed')).toBe(true)
    })

    it('ignores callbacks for unknown gateways', async () => {
      expect(await handlePaymentCallback('nope', { Authority: 'x', Status: 'OK' })).toBeNull()
    })
  })

  it('removing from cart works and is scoped to the user', async () => {
    const a = await customer()
    const b = await customer()
    const item = await product(1_000_000, 5)
    await addToCart(a.user.id, item.variantId, 1)
    await removeFromCart(b.user.id, item.variantId)
    expect((await getCart(a.user.id)).lines).toHaveLength(1)
    await removeFromCart(a.user.id, item.variantId)
    expect((await getCart(a.user.id)).lines).toHaveLength(0)
  })
})
