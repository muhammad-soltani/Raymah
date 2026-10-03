import { and, asc, count, desc, eq, ilike, inArray, isNull, lt, or, sql } from 'drizzle-orm'
import type { AdminOrderDetail, AdminOrderRow, CheckoutResult, OrderDetail, OrderSummary } from '#shared/types/commerce'
import { canTransition, manualTransitions, ORDER_STATUS_LABELS, type OrderStatus } from '#shared/utils/order-status'
import { toEnglishDigits } from '#shared/utils/phone'
import { addresses, orderItems, orders, orderStatusHistory, payments, products, productVariants, users } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { getStoreConfig } from '../utils/store-config'
import { cartLinesForCheckout, removePurchased, shippingFor, variantLabels } from './cart'
import { primaryImages, refreshProductAggregates } from './product'

type Db = ReturnType<typeof useAppContext>['db']
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
type OrderRow = typeof orders.$inferSelect

/** How long an unpaid order keeps its stock reserved. */
export const RESERVATION_MINUTES = 30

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
}

async function notify(phone: string, text: string) {
  try {
    await useAppContext().sms.sendMessage(phone, text)
  } catch (error) {
    console.error('[order] SMS notification failed', error)
  }
}

// ---------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------

/**
 * Creates a pending order from the user's cart and reserves stock, all in one transaction.
 * Prices, availability and totals are computed here — never taken from the client.
 */
export async function createOrder(userId: string, input: { addressId: string, note: string | null }) {
  const { db } = useAppContext()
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
    const shipping = shippingFor(subtotal, config.shipping)
    const customerName = [user.firstName, user.lastName].filter(Boolean).join(' ') || address.recipientName
    const [order] = await tx.insert(orders).values({
      userId,
      subtotal,
      shipping,
      total: subtotal + shipping,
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
      reservedUntil: new Date(Date.now() + RESERVATION_MINUTES * 60_000),
    }).returning()
    await tx.insert(orderItems).values(items.map(i => ({ ...i, orderId: order!.id })))
    await tx.insert(orderStatusHistory).values({ orderId: order!.id, toStatus: 'pending', changedBy: userId })
    for (const productId of new Set(items.map(i => i.productId))) await refreshProductAggregates(tx, productId)
    return order!.id
  })

  return startPayment(orderId)
}

/** Registers a payment with the gateway. On gateway failure the order fails and stock is released. */
export async function startPayment(orderId: string): Promise<CheckoutResult> {
  const { db, payment: gateway, appUrl } = useAppContext()
  const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId) })
  if (!order) throw new AppError('NOT_FOUND')
  if (order.status !== 'pending') throw new AppError('CONFLICT', 'این سفارش در انتظار پرداخت نیست.')

  const [payment] = await db.insert(payments).values({ orderId, provider: gateway.name, amount: order.total }).returning()
  const config = await getStoreConfig()
  try {
    const { authority, redirectUrl } = await gateway.createPayment({
      amount: order.total,
      description: `سفارش ${order.number} — ${config.name}`,
      callbackUrl: new URL('/api/v1/payments/callback', appUrl).href,
      mobile: order.customerPhone,
      orderNumber: order.number,
    })
    await db.update(payments).set({ authority }).where(eq(payments.id, payment!.id))
    return { orderId, number: order.number, redirectUrl }
  } catch (error) {
    console.error('[payment] gateway request failed', error)
    await db.transaction(async (tx) => {
      await tx.update(payments).set({ status: 'failed', failureReason: 'gateway request failed' }).where(eq(payments.id, payment!.id))
      const locked = await lockOrder(tx, orderId)
      if (locked.status === 'pending') await transition(tx, locked, 'failed', { note: 'اتصال به درگاه پرداخت ناموفق بود.' })
    })
    throw new AppError('PAYMENT_FAILED', 'اتصال به درگاه پرداخت برقرار نشد. لطفاً دوباره تلاش کنید.')
  }
}

// ---------------------------------------------------------------------------
// Payment callback
// ---------------------------------------------------------------------------

/**
 * Handles the customer returning from the gateway. Success is decided only by server-side
 * verification. Idempotent: repeated or concurrent callbacks for the same payment are harmless.
 * Returns the order id to show, or null if the payment is unknown.
 */
export async function handlePaymentCallback(query: Record<string, unknown>): Promise<string | null> {
  const { db, payment: gateway } = useAppContext()
  const { authority, cancelled } = gateway.parseCallback(query)
  if (!authority) return null

  const payment = await db.query.payments.findFirst({ where: eq(payments.authority, authority) })
  if (!payment) return null
  if (payment.provider !== gateway.name) return payment.orderId

  // Claim the payment; anyone else arriving now just shows the result page.
  const claimed = await db.update(payments).set({ status: 'verifying' })
    .where(and(eq(payments.id, payment.id), eq(payments.status, 'pending'))).returning({ id: payments.id })
  if (!claimed.length) return payment.orderId

  if (cancelled) {
    await failPayment(payment.id, payment.orderId, 'پرداخت توسط کاربر لغو شد یا ناموفق بود.')
    return payment.orderId
  }

  let result
  try {
    result = await gateway.verifyPayment({ authority, amount: payment.amount })
  } catch (error) {
    // Unknown outcome (network): put it back so a retry of the callback can verify again.
    console.error('[payment] verify request failed', error)
    await db.update(payments).set({ status: 'pending' }).where(eq(payments.id, payment.id))
    return payment.orderId
  }

  if (!result.success) {
    await failPayment(payment.id, payment.orderId, 'پرداخت تأیید نشد.', result.message, result.raw)
    return payment.orderId
  }

  const order = await db.transaction(async (tx) => {
    await tx.update(payments).set({ status: 'paid', refId: result.refId, cardPan: result.cardPan, raw: result.raw, verifiedAt: new Date() })
      .where(eq(payments.id, payment.id))
    const locked = await lockOrder(tx, payment.orderId)
    if (locked.status === 'pending') {
      await transition(tx, locked, 'paid', {
        note: `کد پیگیری پرداخت: ${result.refId}`,
        patch: { paymentStatus: 'paid', paidAt: new Date(), reservedUntil: null },
      })
      if (locked.userId) {
        const variantIds = (await tx.select({ id: orderItems.variantId }).from(orderItems).where(eq(orderItems.orderId, locked.id)))
          .map(i => i.id).filter((id): id is string => !!id)
        await removePurchased(tx, locked.userId, variantIds)
      }
    } else {
      // Paid after the order expired or was cancelled: money taken but stock no longer reserved.
      await tx.update(orders).set({ paymentStatus: 'refund_required' }).where(eq(orders.id, locked.id))
      await tx.insert(orderStatusHistory).values({
        orderId: locked.id, fromStatus: locked.status, toStatus: locked.status,
        note: `پرداخت (کد پیگیری ${result.refId}) پس از انقضای سفارش انجام شد؛ نیاز به بازگشت وجه یا تأیید دستی.`,
      })
    }
    return locked
  })

  if (order.status === 'pending') {
    const config = await getStoreConfig()
    await notify(order.customerPhone, `${config.name}: سفارش ${order.number} با موفقیت پرداخت شد. سپاس از خرید شما.`)
  }
  return payment.orderId
}

async function failPayment(paymentId: string, orderId: string, note: string, reason?: string, raw?: unknown) {
  await useAppContext().db.transaction(async (tx) => {
    await tx.update(payments).set({ status: 'failed', failureReason: reason ?? note, raw: raw ?? null }).where(eq(payments.id, paymentId))
    const order = await lockOrder(tx, orderId)
    if (order.status === 'pending') await transition(tx, order, 'failed', { note })
  })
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
      // Leave orders whose payment is being verified right now; the callback will settle them.
      const [busy] = await tx.select({ n: count() }).from(payments).where(and(eq(payments.orderId, id), eq(payments.status, 'verifying')))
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

  const config = await getStoreConfig()
  if (to === 'shipped') {
    await notify(order.customerPhone, `${config.name}: سفارش ${order.number} ارسال شد. کد رهگیری: ${order.trackingCode}`)
  } else if (to === 'cancelled') {
    await notify(order.customerPhone, `${config.name}: سفارش ${order.number} لغو شد.`)
  }
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

async function summaries(rows: OrderRow[]): Promise<OrderSummary[]> {
  if (!rows.length) return []
  const items = await useAppContext().db.select({ orderId: orderItems.orderId, quantity: orderItems.quantity, imageUrl: orderItems.imageUrl, id: orderItems.id })
    .from(orderItems).where(inArray(orderItems.orderId, rows.map(r => r.id))).orderBy(asc(orderItems.id))
  return rows.map(o => ({
    id: o.id,
    number: o.number,
    status: o.status,
    paymentStatus: o.paymentStatus,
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
    shipping: order.shipping,
    address: order.address,
    note: order.note,
    trackingCode: order.trackingCode,
    reservedUntil: order.status === 'pending' ? order.reservedUntil?.toISOString() ?? null : null,
    items: items.map(i => ({
      id: i.id, productId: i.productId, productName: i.productName, productSlug: i.productSlug, variantLabel: i.variantLabel,
      sku: i.sku, imageUrl: i.imageUrl, unitPrice: i.unitPrice, originalUnitPrice: i.originalUnitPrice, quantity: i.quantity, lineTotal: i.lineTotal,
    })),
    history: history.map(h => ({ status: h.toStatus, note: h.note, createdAt: h.createdAt.toISOString() })),
    payments: paymentRows.map(p => ({
      id: p.id, provider: p.provider, amount: p.amount, status: p.status, refId: p.refId, cardPan: p.cardPan,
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

export async function listAdminOrders(query: { q?: string, status?: OrderStatus, page: number, perPage: number }) {
  const { db } = useAppContext()
  const q = query.q ? toEnglishDigits(query.q).trim() : ''
  const where = and(
    query.status ? eq(orders.status, query.status) : undefined,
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

/** Pending orders with no payment attempt in progress — used by the "pay again" button. */
export async function retryPayment(userId: string, orderId: string) {
  const { db } = useAppContext()
  const order = await db.query.orders.findFirst({ where: and(eq(orders.id, orderId), eq(orders.userId, userId)) })
  if (!order) throw new AppError('NOT_FOUND', 'سفارش پیدا نشد.')
  if (order.status !== 'pending') throw new AppError('CONFLICT', 'این سفارش در انتظار پرداخت نیست.')
  await db.update(payments).set({ status: 'failed', failureReason: 'superseded' })
    .where(and(eq(payments.orderId, orderId), eq(payments.status, 'pending'), isNull(payments.verifiedAt)))
  return startPayment(orderId)
}
