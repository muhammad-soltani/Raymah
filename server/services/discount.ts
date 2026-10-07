import { and, count, desc, eq, ilike, inArray, isNull, sql } from 'drizzle-orm'
import type { DiscountCodeInput } from '#shared/schemas/admin'
import type { AdminDiscountCode } from '#shared/types/admin'
import type { DiscountQuote } from '#shared/types/commerce'
import { describeDiscount, discountAmount, normalizeDiscountCode } from '#shared/utils/discount'
import { formatPrice } from '#shared/utils/format'
import { discountCodes, discountRedemptions } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { isUniqueViolation } from '../utils/db-errors'
import { getStoreConfig } from '../utils/store-config'
import { getCart, shippingFor } from './cart'
import { assertWithinLimit, recordEvent } from './rate-limit'

type Db = ReturnType<typeof useAppContext>['db']
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
type DiscountRow = typeof discountCodes.$inferSelect

/** Least an order can cost after a discount: gateways (Zarinpal) refuse less than 1,000 Toman. */
export const MIN_PAYABLE = 10_000

/**
 * Totals once a code's `amount` is applied. Shipping is still charged (free shipping is judged on
 * the discounted item total), and the discount shrinks if needed so at least MIN_PAYABLE remains.
 * Used for both the checkout preview and the order, so they always agree.
 */
export function totalsWithDiscount(subtotal: number, amount: number, shipping: { flatFee: number, freeOver: number | null }) {
  const fee = subtotal > 0 ? shippingFor(Math.max(subtotal - amount, 1), shipping) : 0
  const discount = Math.max(0, Math.min(amount, subtotal + fee - MIN_PAYABLE))
  return { discount, shipping: fee, total: subtotal - discount + fee }
}

/** Wrong guesses allowed per customer per hour, so codes cannot be brute-forced. */
const QUOTE_LIMIT = { max: 20, windowMs: 3_600_000 }

const invalid = (message: string) => new AppError('VALIDATION_ERROR', message, { discountCode: message })

/** Uses that still count: not released by a failed or unpaid-cancelled order. */
const activeUses = (codeId: number, userId?: string) => and(
  eq(discountRedemptions.codeId, codeId),
  isNull(discountRedemptions.releasedAt),
  userId ? eq(discountRedemptions.userId, userId) : undefined,
)

/**
 * Checks `code` for this customer and item total and returns the amount it takes off.
 * With `lock` (inside the checkout transaction) the code row is locked, so two simultaneous
 * orders cannot both take the last use.
 */
export async function evaluateDiscount(db: Db | Tx, rawCode: string, userId: string, subtotal: number, opts: { lock?: boolean } = {}) {
  const code = normalizeDiscountCode(rawCode)
  const query = db.select().from(discountCodes).where(eq(discountCodes.code, code))
  const [rule] = opts.lock ? await query.for('update') : await query
  if (!rule || !rule.isActive) throw invalid('کد تخفیف معتبر نیست.')
  const now = new Date()
  if (rule.startsAt && rule.startsAt > now) throw invalid('این کد تخفیف هنوز فعال نشده است.')
  if (rule.endsAt && rule.endsAt <= now) throw invalid('مهلت استفاده از این کد تخفیف تمام شده است.')
  if (rule.minSubtotal !== null && subtotal < rule.minSubtotal) {
    throw invalid(`این کد برای خرید از ${formatPrice(rule.minSubtotal)} به بالا است.`)
  }
  if (rule.usageLimit !== null) {
    const [used] = await db.select({ n: count() }).from(discountRedemptions).where(activeUses(rule.id))
    if ((used?.n ?? 0) >= rule.usageLimit) throw invalid('ظرفیت استفاده از این کد تخفیف تمام شده است.')
  }
  if (rule.perUserLimit !== null) {
    const [mine] = await db.select({ n: count() }).from(discountRedemptions).where(activeUses(rule.id, userId))
    if ((mine?.n ?? 0) >= rule.perUserLimit) throw invalid('شما قبلاً از این کد تخفیف استفاده کرده‌اید.')
  }
  const amount = discountAmount(rule, subtotal)
  if (amount <= 0) throw invalid('این کد تخفیفی برای سبد شما ندارد.')
  return { rule, amount }
}

/** Checkout preview of a code against the customer's current cart. Nothing is reserved. */
export async function quoteDiscount(userId: string, code: string): Promise<DiscountQuote> {
  const key = `discount:${userId}`
  await assertWithinLimit(key, QUOTE_LIMIT.max, QUOTE_LIMIT.windowMs)
  const cart = await getCart(userId)
  if (!cart.lines.length) throw invalid('سبد خرید شما خالی است.')
  let result
  try {
    result = await evaluateDiscount(useAppContext().db, code, userId, cart.subtotal)
  } catch (error) {
    await recordEvent(key)
    throw error
  }
  const config = await getStoreConfig()
  const totals = totalsWithDiscount(cart.subtotal, result.amount, config.shipping)
  return { code: result.rule.code, label: describeDiscount(result.rule), subtotal: cart.subtotal, ...totals }
}

export async function recordRedemption(tx: Tx, input: { codeId: number, orderId: string, userId: string, amount: number }) {
  await tx.insert(discountRedemptions).values(input)
}

/** The order will not be paid (failed / cancelled unpaid): its use of the code no longer counts. */
export async function releaseRedemption(tx: Tx, orderId: string) {
  await tx.update(discountRedemptions).set({ releasedAt: new Date() })
    .where(and(eq(discountRedemptions.orderId, orderId), isNull(discountRedemptions.releasedAt)))
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

function toAdmin(row: DiscountRow, usage?: { n: number, total: number }): AdminDiscountCode {
  return {
    id: row.id, code: row.code, description: row.description, type: row.type, value: row.value,
    maxDiscount: row.maxDiscount, minSubtotal: row.minSubtotal,
    startsAt: row.startsAt?.toISOString() ?? null, endsAt: row.endsAt?.toISOString() ?? null,
    usageLimit: row.usageLimit, perUserLimit: row.perUserLimit, isActive: row.isActive,
    usedCount: usage?.n ?? 0, totalDiscount: usage?.total ?? 0, createdAt: row.createdAt.toISOString(),
  }
}

async function usageOf(ids: number[]) {
  if (!ids.length) return new Map<number, { n: number, total: number }>()
  const rows = await useAppContext().db.select({
    codeId: discountRedemptions.codeId, n: count(), total: sql<number>`coalesce(sum(${discountRedemptions.amount}), 0)::bigint`.mapWith(Number),
  }).from(discountRedemptions)
    .where(and(inArray(discountRedemptions.codeId, ids), isNull(discountRedemptions.releasedAt)))
    .groupBy(discountRedemptions.codeId)
  return new Map(rows.map(r => [r.codeId, { n: r.n, total: r.total }]))
}

export async function listDiscountCodes(query: { q?: string, page: number, perPage: number }) {
  const { db } = useAppContext()
  const where = query.q ? ilike(discountCodes.code, `%${query.q.toUpperCase()}%`) : undefined
  const [rows, [total]] = await Promise.all([
    db.select().from(discountCodes).where(where).orderBy(desc(discountCodes.createdAt)).limit(query.perPage).offset((query.page - 1) * query.perPage),
    db.select({ n: count() }).from(discountCodes).where(where),
  ])
  const usage = await usageOf(rows.map(r => r.id))
  return { data: rows.map(r => toAdmin(r, usage.get(r.id))), total: total?.n ?? 0 }
}

function toRow(input: DiscountCodeInput) {
  return {
    code: input.code,
    description: input.description,
    type: input.type,
    // Percent is stored as is; a fixed amount arrives in Toman.
    value: input.type === 'percent' ? input.value : input.value * 10,
    maxDiscount: input.type === 'percent' ? input.maxDiscountToman : null,
    minSubtotal: input.minSubtotalToman,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    usageLimit: input.usageLimit,
    perUserLimit: input.perUserLimit,
    isActive: input.isActive,
  }
}

const codeTaken = () => new AppError('CONFLICT', 'این کد قبلاً ساخته شده است.', { code: 'این کد قبلاً ساخته شده است.' })

export async function createDiscountCode(input: DiscountCodeInput) {
  try {
    const [row] = await useAppContext().db.insert(discountCodes).values(toRow(input)).returning()
    return toAdmin(row!)
  } catch (error) {
    if (isUniqueViolation(error)) throw codeTaken()
    throw error
  }
}

export async function updateDiscountCode(id: number, input: DiscountCodeInput) {
  try {
    const [row] = await useAppContext().db.update(discountCodes).set(toRow(input)).where(eq(discountCodes.id, id)).returning()
    if (!row) throw new AppError('NOT_FOUND')
    return toAdmin(row, (await usageOf([id])).get(id))
  } catch (error) {
    if (isUniqueViolation(error)) throw codeTaken()
    throw error
  }
}

/** Only unused codes can be deleted; a used one keeps its history and is switched off instead. */
export async function deleteDiscountCode(id: number) {
  const { db } = useAppContext()
  const [used] = await db.select({ n: count() }).from(discountRedemptions).where(eq(discountRedemptions.codeId, id))
  if ((used?.n ?? 0) > 0) throw new AppError('CONFLICT', 'این کد در سفارش‌ها استفاده شده است؛ به‌جای حذف، آن را غیرفعال کنید.')
  const deleted = await db.delete(discountCodes).where(eq(discountCodes.id, id)).returning({ id: discountCodes.id })
  if (!deleted.length) throw new AppError('NOT_FOUND')
}
