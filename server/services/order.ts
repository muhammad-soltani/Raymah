import { and, asc, count, desc, eq, ilike, inArray, isNull, lt, or, sql } from 'drizzle-orm'
import type { CardReceiptInput } from '#shared/schemas/commerce'
import type { AdminOrderDetail, AdminOrderRow, CheckoutResult, OrderDetail, OrderSummary } from '#shared/types/commerce'
import { canTransition, manualTransitions, ORDER_STATUS_LABELS, type OrderStatus } from '#shared/utils/order-status'
import { PAYMENT_METHODS, type PaymentMethod } from '#shared/utils/payment-methods'
import { renderSmsTemplate, type SmsTemplateKey } from '#shared/utils/sms-templates'
import { toEnglishDigits } from '#shared/utils/phone'
import { addresses, categories, orderItems, orders, orderStatusHistory, payments, products, productVariants, users } from '../db/schema'
import type { PaymentLineItem } from '../providers/payment'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { getStoreConfig } from '../utils/store-config'
import { cartLinesForCheckout, removePurchased, shippingFor, variantLabels } from './cart'
import { evaluateDiscount, recordRedemption, releaseRedemption, totalsWithDiscount } from './discount'
import { assertMethodEnabled, cardToCardInfo, getPaymentSettings } from './payment-settings'
import { primaryImages, refreshProductAggregates } from './product'

type Db = ReturnType<typeof useAppContext>['db']
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
type OrderRow = typeof orders.$inferSelect

/** How long an unpaid order keeps its stock reserved while the customer pays online. */
export const RESERVATION_MINUTES = 30

/** Payment attempts in these states are being settled; the order must not expire under them. */
const IN_PROGRESS_PAYMENTS = ['verifying', 'review'] as const

const asMethod = (value: string | null): PaymentMethod | null =>
  (PAYMENT_METHODS as readonly string[]).includes(value ?? '') ? value as PaymentMethod : null

/** How long an order paid by `method` keeps its stock, counted from when it was placed. */
async function reservationMs(method: PaymentMethod) {
  if (method !== 'card_to_card') return RESERVATION_MINUTES * 60_000
  return (await getPaymentSettings()).cardToCard.reserveHours * 3_600_000
}

// ---------------------------------------------------------------------------
// Stock & status helpers (always called inside a transaction holding the order row lock)
// ---------------------------------------------------------------------------

async function lockOrder(tx: Tx, orderId: string) {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for('update')
  if (!order) throw new AppError('NOT_FOUND')
  return order
}

/** Returns reserved stock to the shelf exactly once per order. */
async function releaseStock(tx: Tx, order: OrderRow) {
  if (order.stockReleased) return
  const items = await tx.select({ variantId: orderItems.variantId, productId: orderItems.productId, quantity: orderItems.quantity })
    .from(orderItems).where(eq(orderItems.orderId, order.id))
  for (const item of items) {
    if (item.variantId) {
      await tx.update(productVariants).set({ stock: sql`${productVariants.stock} + ${item.quantity}` })
        .where(eq(productVariants.id, item.variantId))
    }
  }
  await tx.update(orders).set({ stockReleased: true }).where(eq(orders.id, order.id))
  for (const productId of new Set(items.map(i => i.productId).filter((id): id is string => !!id))) {
    await refreshProductAggregates(tx, productId)
  }
}

async function transition(tx: Tx, order: OrderRow, to: OrderStatus, opts: { note?: string | null, by?: string | null, patch?: Partial<typeof orders.$inferInsert> } = {}) {
  if (!canTransition(order.status, to)) {
    throw new AppError('CONFLICT', `تغییر وضعیت از «${ORDER_STATUS_LABELS[order.status]}» به «${ORDER_STATUS_LABELS[to]}» مجاز نیست.`)
  }
  await tx.update(orders).set({ status: to, ...opts.patch }).where(eq(orders.id, order.id))
  await tx.insert(orderStatusHistory).values({ orderId: order.id, fromStatus: order.status, toStatus: to, note: opts.note ?? null, changedBy: opts.by ?? null })
  if (to === 'cancelled' || to === 'failed') await releaseStock(tx, order)
  // An order that will never be paid gives its discount-code use back.
  if (to === 'failed' || (to === 'cancelled' && order.paymentStatus === 'unpaid')) await releaseRedemption(tx, order.id)
}

/** Customer SMS; a failed send is logged and never blocks the order change. */
async function notify(phone: string, template: SmsTemplateKey, args: (string | number)[]) {
  try {
    const values = args.map(String)
    const { name } = await getStoreConfig()
    await useAppContext().sms.send(phone, { template, args: values, text: renderSmsTemplate(template, name, values) })
  } catch (error) {
    console.error(`[order] SMS "${template}" failed`, error)
  }
}

// ---------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------

/**
 * Creates a pending order from the user's cart and reserves stock, all in one transaction.
 * Prices, availability and totals are computed here — never taken from the client.
 */
export async function createOrder(userId: string, input: { addressId: string, note: string | null, paymentMethod: PaymentMethod, discountCode?: string | null }) {
  const { db } = useAppContext()
  await assertMethodEnabled(input.paymentMethod)
  const reserveFor = await reservationMs(input.paymentMethod)
  const lines = await cartLinesForCheckout(userId)
  if (!lines.length) throw new AppError('VALIDATION_ERROR', 'سبد خرید شما خالی است.')

  const address = await db.query.addresses.findFirst({ where: and(eq(addresses.id, input.addressId), eq(addresses.userId, userId)) })
  if (!address) throw new AppError('VALIDATION_ERROR', 'نشانی انتخاب‌شده پیدا نشد.', { addressId: 'نشانی انتخاب‌شده پیدا نشد.' })
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) })
  if (!user) throw new AppError('UNAUTHORIZED')
  const config = await getStoreConfig()

  const orderId = await db.transaction(async (tx) => {
    // Lock the variants so concurrent checkouts cannot oversell the last item.
    const variantIds = lines.map(l => l.variantId)
    const rows = await tx.select({ variant: productVariants, product: { id: products.id, name: products.name, slug: products.slug, status: products.status } })
      .from(productVariants).innerJoin(products, eq(productVariants.productId, products.id))
      .where(inArray(productVariants.id, variantIds))
      .for('update', { of: productVariants })
    const byId = new Map(rows.map(r => [r.variant.id, r]))
    const [labels, images] = await Promise.all([variantLabels(tx, variantIds), primaryImages([...new Set(rows.map(r => r.product.id))])])

    const items = lines.map((line) => {
      const row = byId.get(line.variantId)
      if (!row || row.product.status !== 'published' || !row.variant.isActive) {
        throw new AppError('CONFLICT', `«${row?.product.name ?? 'یکی از کالاها'}» دیگر در دسترس نیست. آن را از سبد خرید حذف کنید.`)
      }
      if (row.variant.stock < line.quantity) {
        throw new AppError('OUT_OF_STOCK', row.variant.stock > 0
          ? `از «${row.product.name}» فقط ${row.variant.stock} عدد موجود است.`
          : `«${row.product.name}» ناموجود شده است.`)
      }
      const unitPrice = row.variant.discountPrice ?? row.variant.price
      return {
        productId: row.product.id,
        variantId: row.variant.id,
        productName: row.product.name,
        productSlug: row.product.slug,
        variantLabel: labels.get(row.variant.id) ?? null,
        sku: row.variant.sku,
        imageUrl: images.get(row.product.id)?.sizes.thumb.url ?? null,
        unitPrice,
        originalUnitPrice: row.variant.price,
        quantity: line.quantity,
        lineTotal: unitPrice * line.quantity,
      }
    })

    for (const item of items) {
      const updated = await tx.update(productVariants).set({ stock: sql`${productVariants.stock} - ${item.quantity}` })
        .where(and(eq(productVariants.id, item.variantId), sql`${productVariants.stock} >= ${item.quantity}`))
        .returning({ id: productVariants.id })
      if (!updated.length) throw new AppError('OUT_OF_STOCK', `«${item.productName}» ناموجود شده است.`)
    }

    const subtotal = items.reduce((sum, i) => sum + i.lineTotal, 0)
    // The code is checked again here, under a row lock, whatever the checkout page showed.
    const applied = input.discountCode ? await evaluateDiscount(tx, input.discountCode, userId, subtotal, { lock: true }) : null
    // Free shipping is judged on what the customer actually pays for the items.
    const { discount, shipping } = applied
      ? totalsWithDiscount(subtotal, applied.amount, config.shipping)
      : { discount: 0, shipping: shippingFor(subtotal, config.shipping) }
    const customerName = [user.firstName, user.lastName].filter(Boolean).join(' ') || address.recipientName
    const [order] = await tx.insert(orders).values({
      userId,
      subtotal,
      discount,
      discountCode: applied?.rule.code ?? null,
      shipping,
      total: subtotal - discount + shipping,
      customerName,
      customerPhone: user.phone,
      address: {
        recipientName: address.recipientName,
        recipientPhone: address.recipientPhone,
        province: address.province,
        city: address.city,
        postalCode: address.postalCode,
        addressLine: address.addressLine,
      },
      note: input.note,
      paymentMethod: input.paymentMethod,
      reservedUntil: new Date(Date.now() + reserveFor),
    }).returning()
    await tx.insert(orderItems).values(items.map(i => ({ ...i, orderId: order!.id })))
    await tx.insert(orderStatusHistory).values({ orderId: order!.id, toStatus: 'pending', changedBy: userId })
    if (applied) await recordRedemption(tx, { codeId: applied.rule.id, orderId: order!.id, userId, amount: discount })
    for (const productId of new Set(items.map(i => i.productId))) await refreshProductAggregates(tx, productId)
    return order!.id
  })

  return startPayment(orderId)
}

/** Line items in the shape gateways want (SnappPay and DigiPay send the basket along). */
async function paymentLines(orderId: string): Promise<PaymentLineItem[]> {
  const rows = await useAppContext().db.select({
    id: orderItems.id, name: orderItems.productName, sku: orderItems.sku, productId: orderItems.productId,
    quantity: orderItems.quantity, unitPrice: orderItems.unitPrice, lineTotal: orderItems.lineTotal,
    categoryId: categories.id, categoryName: categories.name,
  }).from(orderItems)
    .leftJoin(products, eq(orderItems.productId, products.id))
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.id))
  return rows.map(r => ({
    id: r.id, name: r.name, code: r.sku ?? r.productId ?? String(r.id), quantity: r.quantity, unitPrice: r.unitPrice, lineTotal: r.lineTotal,
    categoryId: r.categoryId === null ? null : String(r.categoryId), categoryName: r.categoryName,
  }))
}

/**
 * Starts paying for a pending order with its chosen method. Online gateways return their page;
 * card-to-card opens a payment awaiting the customer's transfer details and returns the order page.
 * On gateway failure the order fails and stock is released.
 */
export async function startPayment(orderId: string): Promise<CheckoutResult> {
  const { db, gateways, appUrl } = useAppContext()
  const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId) })
  if (!order) throw new AppError('NOT_FOUND')
  if (order.status !== 'pending') throw new AppError('CONFLICT', 'این سفارش در انتظار پرداخت نیست.')
  const method = asMethod(order.paymentMethod) ?? 'zarinpal'

  if (method === 'card_to_card') {
    const open = await db.query.payments.findFirst({
      where: and(eq(payments.orderId, orderId), eq(payments.provider, 'card_to_card'), inArray(payments.status, ['pending', 'review'])),
    })
    if (!open) await db.insert(payments).values({ orderId, provider: 'card_to_card', amount: order.total })
    return { orderId, number: order.number, redirectUrl: `/account/orders/${orderId}` }
  }

  const gateway = gateways.get(method)
  if (!gateway) throw new AppError('PAYMENT_FAILED', 'این روش پرداخت در حال حاضر در دسترس نیست. روش دیگری انتخاب کنید.')
  const [payment] = await db.insert(payments).values({ orderId, provider: gateway.name, amount: order.total }).returning()
  const config = await getStoreConfig()
  try {
    const { authority, redirectUrl, meta } = await gateway.createPayment({
      paymentId: payment!.id,
      amount: order.total,
      description: `سفارش ${order.number} — ${config.name}`,
      storeName: config.name,
      callbackUrl: new URL(`/api/v1/payments/callback/${gateway.name}`, appUrl).href,
      mobile: order.customerPhone,
      orderNumber: order.number,
      shipping: order.shipping,
      discount: order.discount,
      items: await paymentLines(orderId),
    })
    await db.update(payments).set({ authority, meta: meta ?? null }).where(eq(payments.id, payment!.id))
    return { orderId, number: order.number, redirectUrl }
  } catch (error) {
    console.error(`[payment:${gateway.name}] gateway request failed`, error)
    await db.transaction(async (tx) => {
      await tx.update(payments).set({ status: 'failed', failureReason: 'gateway request failed' }).where(eq(payments.id, payment!.id))
      const locked = await lockOrder(tx, orderId)
      if (locked.status === 'pending') await transition(tx, locked, 'failed', { note: 'اتصال به درگاه پرداخت ناموفق بود.' })
    })
    throw new AppError('PAYMENT_FAILED', 'اتصال به درگاه پرداخت برقرار نشد. لطفاً دوباره تلاش کنید.')
  }
}

/**
 * Records a confirmed payment. Pending orders become paid and leave the cart; an order that
 * expired or was cancelled meanwhile is flagged for a refund instead (its stock is gone).
 * Returns true when the order became paid.
 */
async function settlePaidOrder(tx: Tx, orderId: string, refId: string, by: string | null) {
  const locked = await lockOrder(tx, orderId)
  if (locked.status === 'pending') {
    await transition(tx, locked, 'paid', {
      note: `کد پیگیری پرداخت: ${refId}`,
      by,
      patch: { paymentStatus: 'paid', paidAt: new Date(), reservedUntil: null },
    })
    if (locked.userId) {
      const variantIds = (await tx.select({ id: orderItems.variantId }).from(orderItems).where(eq(orderItems.orderId, locked.id)))
        .map(i => i.id).filter((id): id is string => !!id)
      await removePurchased(tx, locked.userId, variantIds)
    }
    return { order: locked, paid: true }
  }
  await tx.update(orders).set({ paymentStatus: 'refund_required' }).where(eq(orders.id, locked.id))
  await tx.insert(orderStatusHistory).values({
    orderId: locked.id, fromStatus: locked.status, toStatus: locked.status, changedBy: by,
    note: `پرداخت (کد پیگیری ${refId}) پس از انقضا یا لغو سفارش تأیید شد؛ نیاز به بازگشت وجه یا تأیید دستی.`,
  })
  return { order: locked, paid: false }
}

async function notifyPaid(order: OrderRow) {
  await notify(order.customerPhone, 'order_paid', [order.number])
}

// ---------------------------------------------------------------------------
// Payment callback
// ---------------------------------------------------------------------------

/**
 * Handles the customer returning from gateway `provider` (query string or posted form).
 * Success is decided only by server-side verification. Idempotent: repeated or concurrent
 * callbacks for the same payment are harmless. Returns the order id to show, or null if the
 * payment is unknown.
 */
export async function handlePaymentCallback(provider: string, params: Record<string, unknown>): Promise<string | null> {
  const { db, gateways } = useAppContext()
  const gateway = gateways.get(provider)
  if (!gateway) return null
  const { authority, cancelled } = gateway.parseCallback(params)
  if (!authority) return null

  const payment = await db.query.payments.findFirst({ where: eq(payments.authority, authority) })
  if (!payment) return null
  if (payment.provider !== gateway.name) return payment.orderId

  // Claim the payment; anyone else arriving now just shows the result page.
  const claimed = await db.update(payments).set({ status: 'verifying' })
    .where(and(eq(payments.id, payment.id), eq(payments.status, 'pending'))).returning({ id: payments.id })
  if (!claimed.length) return payment.orderId
  const meta = payment.meta ?? {}

  if (cancelled) {
    await gateway.abandonPayment?.({ authority, meta }).catch(error => console.error(`[payment:${provider}] abandon failed`, error))
    await failPayment(payment.id, payment.orderId, 'پرداخت توسط کاربر لغو شد یا ناموفق بود.')
    return payment.orderId
  }

  let result
  try {
    result = await gateway.verifyPayment({ authority, amount: payment.amount, meta, callback: params })
  } catch (error) {
    // Unknown outcome (network): put it back so a retry of the callback can verify again.
    console.error(`[payment:${provider}] verify request failed`, error)
    await db.update(payments).set({ status: 'pending' }).where(eq(payments.id, payment.id))
    return payment.orderId
  }

  if (!result.success) {
    await failPayment(payment.id, payment.orderId, 'پرداخت تأیید نشد.', result.message, result.raw)
    return payment.orderId
  }

  const { order, paid } = await db.transaction(async (tx) => {
    await tx.update(payments).set({
      status: 'paid', refId: result.refId, cardPan: result.cardPan, raw: result.raw, verifiedAt: new Date(),
      meta: { ...meta, ...result.meta },
    }).where(eq(payments.id, payment.id))
    return settlePaidOrder(tx, payment.orderId, result.refId, null)
  })
  if (paid) await notifyPaid(order)
  return payment.orderId
}

/** The callback address used before each gateway had its own; still served for payments started then. */
export async function handleLegacyPaymentCallback(query: Record<string, unknown>) {
  const authority = typeof query.Authority === 'string' ? query.Authority : null
  if (!authority) return null
  const payment = await useAppContext().db.query.payments.findFirst({ where: eq(payments.authority, authority) })
  return payment ? handlePaymentCallback(payment.provider, query) : null
}

async function failPayment(paymentId: string, orderId: string, note: string, reason?: string, raw?: unknown) {
  await useAppContext().db.transaction(async (tx) => {
    await tx.update(payments).set({ status: 'failed', failureReason: reason ?? note, raw: raw ?? null }).where(eq(payments.id, paymentId))
    const order = await lockOrder(tx, orderId)
    if (order.status === 'pending') await transition(tx, order, 'failed', { note })
  })
}

// ---------------------------------------------------------------------------
// Card-to-card
// ---------------------------------------------------------------------------

/**
 * The customer reports a card-to-card transfer. The payment waits for an admin, and the order
 * stops expiring meanwhile so its stock stays reserved.
 */
export async function submitCardReceipt(userId: string, orderId: string, input: CardReceiptInput) {
  const { db } = useAppContext()
  await db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, userId))).for('update')
    if (!order) throw new AppError('NOT_FOUND', 'سفارش پیدا نشد.')
    if (order.status !== 'pending' || order.paymentMethod !== 'card_to_card') {
      throw new AppError('CONFLICT', 'این سفارش در انتظار پرداخت کارت به کارت نیست.')
    }
    const open = await tx.select().from(payments)
      .where(and(eq(payments.orderId, orderId), eq(payments.provider, 'card_to_card'), inArray(payments.status, ['pending', 'review'])))
    if (open.some(p => p.status === 'review')) {
      throw new AppError('CONFLICT', 'اطلاعات واریز این سفارش قبلاً ثبت شده و در حال بررسی است.')
    }
    const receipt = { ...input, submittedAt: new Date().toISOString() }
    if (open[0]) {
      await tx.update(payments).set({ status: 'review', receipt }).where(eq(payments.id, open[0].id))
    } else {
      await tx.insert(payments).values({ orderId, provider: 'card_to_card', amount: order.total, status: 'review', receipt })
    }
    await tx.update(orders).set({ reservedUntil: null }).where(eq(orders.id, orderId))
    await tx.insert(orderStatusHistory).values({
      orderId, fromStatus: 'pending', toStatus: 'pending', changedBy: userId,
      note: `اطلاعات واریز کارت به کارت ثبت شد (پیگیری ${input.referenceNumber}) و در انتظار تأیید است.`,
    })
  })
  return getUserOrder(userId, orderId)
}

/**
 * An admin confirms or rejects a card-to-card transfer after checking the bank account.
 * Rejected: the customer sees the reason and may submit corrected details before the order expires.
 */
export async function reviewCardPayment(adminId: string, orderId: string, input: { paymentId: string, approve: boolean, note: string | null }) {
  const { db } = useAppContext()
  const settings = await getPaymentSettings()
  const outcome = await db.transaction(async (tx) => {
    await lockOrder(tx, orderId)
    const [payment] = await tx.select().from(payments).where(and(eq(payments.id, input.paymentId), eq(payments.orderId, orderId))).for('update')
    if (!payment || payment.provider !== 'card_to_card') throw new AppError('NOT_FOUND', 'پرداخت پیدا نشد.')
    if (payment.status !== 'review') throw new AppError('CONFLICT', 'این پرداخت در انتظار بررسی نیست.')
    const reviewed = { reviewedBy: adminId, reviewedAt: new Date(), reviewNote: input.note }

    if (input.approve) {
      const refId = payment.receipt?.referenceNumber ?? '—'
      await tx.update(payments).set({
        ...reviewed, status: 'paid', refId, cardPan: payment.receipt ? `****${payment.receipt.cardLast4}` : null, verifiedAt: new Date(),
      }).where(eq(payments.id, payment.id))
      return { approved: true as const, ...(await settlePaidOrder(tx, orderId, refId, adminId)) }
    }

    await tx.update(payments).set({ ...reviewed, status: 'failed', failureReason: 'rejected by admin' }).where(eq(payments.id, payment.id))
    const order = await lockOrder(tx, orderId)
    if (order.status === 'pending') {
      // Give the customer a fresh window to send correct details.
      await tx.update(orders).set({ reservedUntil: new Date(Date.now() + settings.cardToCard.reserveHours * 3_600_000) }).where(eq(orders.id, orderId))
    }
    await tx.insert(orderStatusHistory).values({
      orderId, fromStatus: order.status, toStatus: order.status, changedBy: adminId, note: `پرداخت کارت به کارت تأیید نشد: ${input.note}`,
    })
    return { approved: false as const, order, paid: false }
  })

  if (outcome.approved && outcome.paid) {
    await notifyPaid(outcome.order)
  } else if (!outcome.approved) {
    await notify(outcome.order.customerPhone, 'card_payment_rejected', [outcome.order.number])
  }
  return getAdminOrder(orderId)
}

export async function pendingCardReviewCount() {
  const [row] = await useAppContext().db.select({ n: count() }).from(payments).where(eq(payments.status, 'review'))
  return row?.n ?? 0
}

/** Fails unpaid orders whose reservation expired, returning their stock. Run periodically. */
export async function expireStaleOrders() {
  const { db } = useAppContext()
  const stale = await db.select({ id: orders.id }).from(orders)
    .where(and(eq(orders.status, 'pending'), lt(orders.reservedUntil, new Date())))
  let expired = 0
  for (const { id } of stale) {
    await db.transaction(async (tx) => {
      const order = await lockOrder(tx, id)
      if (order.status !== 'pending') return
      // Leave orders whose payment is being verified or reviewed right now; that settles them.
      const [busy] = await tx.select({ n: count() }).from(payments).where(and(eq(payments.orderId, id), inArray(payments.status, IN_PROGRESS_PAYMENTS)))
      if ((busy?.n ?? 0) > 0) return
      await tx.update(payments).set({ status: 'failed', failureReason: 'expired' }).where(and(eq(payments.orderId, id), eq(payments.status, 'pending')))
      await transition(tx, order, 'failed', { note: 'مهلت پرداخت به پایان رسید.' })
      expired++
    })
  }
  return expired
}

// ---------------------------------------------------------------------------
// Admin status changes
// ---------------------------------------------------------------------------

export async function changeOrderStatus(orderId: string, to: OrderStatus, opts: { note: string | null, trackingCode: string | null, by: string }) {
  const { db } = useAppContext()
  const order = await db.transaction(async (tx) => {
    const order = await lockOrder(tx, orderId)
    if (!manualTransitions(order.status).includes(to)) {
      throw new AppError('CONFLICT', `تغییر وضعیت از «${ORDER_STATUS_LABELS[order.status]}» به «${ORDER_STATUS_LABELS[to]}» مجاز نیست.`)
    }
    if (to === 'shipped' && !opts.trackingCode && !order.trackingCode) {
      throw new AppError('VALIDATION_ERROR', 'برای ارسال، کد رهگیری مرسوله را وارد کنید.', { trackingCode: 'کد رهگیری را وارد کنید.' })
    }
    const patch: Partial<typeof orders.$inferInsert> = {}
    if (opts.trackingCode) patch.trackingCode = opts.trackingCode
    // Cancelling a paid order: the customer must be refunded (handled outside the system).
    if (to === 'cancelled' && order.paymentStatus === 'paid') patch.paymentStatus = 'refund_required'
    await transition(tx, order, to, { note: opts.note, by: opts.by, patch })
    return { ...order, trackingCode: opts.trackingCode ?? order.trackingCode }
  })

  if (to === 'shipped') {
    await reportShipment(order)
    await notify(order.customerPhone, 'order_shipped', [order.number, order.trackingCode ?? ''])
  } else if (to === 'cancelled') {
    await notify(order.customerPhone, 'order_cancelled', [order.number])
  }
}

/**
 * Credit/BNPL gateways (DigiPay) start collecting instalments once told the goods shipped.
 * A failure is recorded on the order for the admin; it never blocks shipping.
 */
async function reportShipment(order: OrderRow) {
  const { db, gateways } = useAppContext()
  const payment = await db.query.payments.findFirst({ where: and(eq(payments.orderId, order.id), eq(payments.status, 'paid')) })
  const gateway = payment && gateways.get(payment.provider)
  if (!payment?.authority || !gateway?.reportShipment) return
  const codes = (await paymentLines(order.id)).map(l => l.code)
  try {
    await gateway.reportShipment({ authority: payment.authority, refId: payment.refId, meta: payment.meta ?? {}, orderNumber: order.number, productCodes: codes })
  } catch (error) {
    console.error(`[payment:${gateway.name}] shipment report failed`, error)
    await db.insert(orderStatusHistory).values({
      orderId: order.id, fromStatus: 'shipped', toStatus: 'shipped',
      note: `اعلام ارسال به ${gateway.name} ناموفق بود؛ آن را در پنل ${gateway.name} ثبت کنید.`,
    })
  }
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

async function summaries(rows: OrderRow[]): Promise<OrderSummary[]> {
  if (!rows.length) return []
  const { db } = useAppContext()
  const ids = rows.map(r => r.id)
  const [items, inReview] = await Promise.all([
    db.select({ orderId: orderItems.orderId, quantity: orderItems.quantity, imageUrl: orderItems.imageUrl, id: orderItems.id })
      .from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(asc(orderItems.id)),
    db.select({ orderId: payments.orderId }).from(payments).where(and(inArray(payments.orderId, ids), eq(payments.status, 'review'))),
  ])
  const reviewing = new Set(inReview.map(p => p.orderId))
  return rows.map(o => ({
    id: o.id,
    number: o.number,
    status: o.status,
    paymentStatus: o.paymentStatus,
    paymentMethod: asMethod(o.paymentMethod),
    awaitingReview: reviewing.has(o.id),
    total: o.total,
    itemCount: items.filter(i => i.orderId === o.id).reduce((s, i) => s + i.quantity, 0),
    createdAt: o.createdAt.toISOString(),
    firstImageUrl: items.find(i => i.orderId === o.id && i.imageUrl)?.imageUrl ?? null,
  }))
}

async function detail(order: OrderRow): Promise<OrderDetail> {
  const { db } = useAppContext()
  const [[summary], items, history, paymentRows] = await Promise.all([
    summaries([order]),
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)).orderBy(asc(orderItems.id)),
    db.select().from(orderStatusHistory).where(eq(orderStatusHistory.orderId, order.id)).orderBy(asc(orderStatusHistory.id)), // insertion order: immune to clock adjustments
    db.select().from(payments).where(eq(payments.orderId, order.id)).orderBy(desc(payments.createdAt)),
  ])
  return {
    ...summary!,
    subtotal: order.subtotal,
    discount: order.discount,
    discountCode: order.discountCode,
    shipping: order.shipping,
    address: order.address,
    note: order.note,
    trackingCode: order.trackingCode,
    reservedUntil: order.status === 'pending' ? order.reservedUntil?.toISOString() ?? null : null,
    cardToCard: order.status === 'pending' && order.paymentMethod === 'card_to_card' ? await cardToCardInfo() : null,
    items: items.map(i => ({
      id: i.id, productId: i.productId, productName: i.productName, productSlug: i.productSlug, variantLabel: i.variantLabel,
      sku: i.sku, imageUrl: i.imageUrl, unitPrice: i.unitPrice, originalUnitPrice: i.originalUnitPrice, quantity: i.quantity, lineTotal: i.lineTotal,
    })),
    history: history.map(h => ({ status: h.toStatus, note: h.note, createdAt: h.createdAt.toISOString() })),
    payments: paymentRows.map(p => ({
      id: p.id, provider: p.provider, amount: p.amount, status: p.status, refId: p.refId, cardPan: p.cardPan,
      receipt: p.receipt ?? null, reviewNote: p.reviewNote,
      createdAt: p.createdAt.toISOString(), verifiedAt: p.verifiedAt?.toISOString() ?? null,
    })),
  }
}

/** The user's own orders only. */
export async function listUserOrders(userId: string, page: number, perPage: number) {
  const { db } = useAppContext()
  const [rows, [total]] = await Promise.all([
    db.select().from(orders).where(eq(orders.userId, userId)).orderBy(desc(orders.createdAt)).limit(perPage).offset((page - 1) * perPage),
    db.select({ n: count() }).from(orders).where(eq(orders.userId, userId)),
  ])
  return { data: await summaries(rows), total: total?.n ?? 0 }
}

/** Returns NOT_FOUND (not FORBIDDEN) for other users' orders, so ids cannot be probed. */
export async function getUserOrder(userId: string, orderId: string): Promise<OrderDetail> {
  const order = await useAppContext().db.query.orders.findFirst({ where: and(eq(orders.id, orderId), eq(orders.userId, userId)) })
  if (!order) throw new AppError('NOT_FOUND', 'سفارش پیدا نشد.')
  return detail(order)
}

export async function listAdminOrders(query: { q?: string, status?: OrderStatus, awaitingReview?: boolean, page: number, perPage: number }) {
  const { db } = useAppContext()
  const q = query.q ? toEnglishDigits(query.q).trim() : ''
  const where = and(
    query.status ? eq(orders.status, query.status) : undefined,
    query.awaitingReview
      ? inArray(orders.id, db.select({ id: payments.orderId }).from(payments).where(eq(payments.status, 'review')))
      : undefined,
    q ? or(
      /^\d+$/.test(q) && q.length <= 9 ? eq(orders.number, Number(q)) : undefined,
      ilike(orders.customerPhone, `%${q}%`),
      ilike(orders.customerName, `%${q}%`),
    ) : undefined,
  )
  const [rows, [total]] = await Promise.all([
    db.select().from(orders).where(where).orderBy(desc(orders.createdAt)).limit(query.perPage).offset((query.page - 1) * query.perPage),
    db.select({ n: count() }).from(orders).where(where),
  ])
  const base = await summaries(rows)
  const data: AdminOrderRow[] = base.map((s, i) => ({ ...s, customerName: rows[i]!.customerName, customerPhone: rows[i]!.customerPhone }))
  return { data, total: total?.n ?? 0 }
}

export async function getAdminOrder(orderId: string): Promise<AdminOrderDetail> {
  const order = await useAppContext().db.query.orders.findFirst({ where: eq(orders.id, orderId) })
  if (!order) throw new AppError('NOT_FOUND', 'سفارش پیدا نشد.')
  return {
    ...(await detail(order)),
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    userId: order.userId,
    allowedTransitions: [...manualTransitions(order.status)],
  }
}

/**
 * "Pay again" for a pending order, optionally with another method. Switching never extends the
 * reservation past what the new method allows from when the order was placed.
 */
export async function retryPayment(userId: string, orderId: string, paymentMethod?: PaymentMethod) {
  const { db } = useAppContext()
  const order = await db.query.orders.findFirst({ where: and(eq(orders.id, orderId), eq(orders.userId, userId)) })
  if (!order) throw new AppError('NOT_FOUND', 'سفارش پیدا نشد.')
  if (order.status !== 'pending') throw new AppError('CONFLICT', 'این سفارش در انتظار پرداخت نیست.')
  const busy = await db.query.payments.findFirst({ where: and(eq(payments.orderId, orderId), inArray(payments.status, IN_PROGRESS_PAYMENTS)) })
  if (busy) throw new AppError('CONFLICT', busy.status === 'review' ? 'اطلاعات واریز این سفارش در حال بررسی است.' : 'پرداخت این سفارش در حال بررسی است.')

  const method = paymentMethod ?? asMethod(order.paymentMethod) ?? 'zarinpal'
  await assertMethodEnabled(method)
  if (method !== order.paymentMethod) {
    const until = new Date(order.createdAt.getTime() + await reservationMs(method))
    const reservedUntil = order.reservedUntil && order.reservedUntil > until ? order.reservedUntil : until
    if (reservedUntil <= new Date()) throw new AppError('CONFLICT', 'مهلت پرداخت این سفارش با این روش گذشته است. لطفاً دوباره سفارش دهید.')
    await db.update(orders).set({ paymentMethod: method, reservedUntil }).where(eq(orders.id, orderId))
  }
  await db.update(payments).set({ status: 'failed', failureReason: 'superseded' })
    .where(and(eq(payments.orderId, orderId), eq(payments.status, 'pending'), isNull(payments.verifiedAt)))
  return startPayment(orderId)
}
