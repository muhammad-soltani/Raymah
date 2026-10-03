import { and, avg, count, desc, eq, inArray, notInArray } from 'drizzle-orm'
import type { ReviewInput } from '#shared/schemas/content'
import type { AdminReview, MyReview, PublicReview, RatingSummary, ReviewStatus } from '#shared/types/content'
import { orderItems, orders, products, reviews, users } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'

type ReviewRow = typeof reviews.$inferSelect

function toPublic(r: ReviewRow): PublicReview {
  return { id: r.id, authorName: r.authorName, rating: r.rating, text: r.text, isVerifiedPurchase: r.isVerifiedPurchase, createdAt: r.createdAt.toISOString() }
}

/** "سارا ا." — first name and last initial, never the phone number. */
function displayName(user: { firstName: string | null, lastName: string | null }) {
  if (!user.firstName) return 'کاربر رایماه'
  return user.lastName ? `${user.firstName} ${user.lastName[0]}.` : user.firstName
}

/** Recomputes the product's denormalized rating from approved reviews. */
export async function refreshProductRating(productId: string) {
  const { db } = useAppContext()
  const [row] = await db.select({ n: count(), avg: avg(reviews.rating) }).from(reviews)
    .where(and(eq(reviews.productId, productId), eq(reviews.status, 'approved')))
  await db.update(products).set({
    ratingCount: row?.n ?? 0,
    ratingAverage: row?.avg ? Math.round(Number(row.avg) * 10) / 10 : 0,
  }).where(eq(products.id, productId))
}

async function publishedProductBySlug(slug: string) {
  const product = await useAppContext().db.query.products.findFirst({ where: and(eq(products.slug, slug), eq(products.status, 'published')) })
  if (!product) throw new AppError('NOT_FOUND', 'محصول پیدا نشد.')
  return product
}

async function hasPurchased(userId: string, productId: string) {
  const [row] = await useAppContext().db.select({ n: count() }).from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(and(
      eq(orders.userId, userId),
      eq(orderItems.productId, productId),
      eq(orders.paymentStatus, 'paid'),
      notInArray(orders.status, ['cancelled', 'failed']),
    ))
  return (row?.n ?? 0) > 0
}

/**
 * Creates the user's review for a product, or updates it. Any edit sends it back to
 * moderation, so an approved review cannot be swapped for unmoderated text.
 */
export async function submitReview(userId: string, productSlug: string, input: ReviewInput) {
  const { db } = useAppContext()
  const product = await publishedProductBySlug(productSlug)
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) })
  if (!user) throw new AppError('UNAUTHORIZED')

  const values = {
    rating: input.rating,
    text: input.text,
    authorName: displayName(user),
    status: 'pending' as const,
    isVerifiedPurchase: await hasPurchased(userId, product.id),
    moderatedBy: null,
    moderatedAt: null,
  }
  const [row] = await db.insert(reviews).values({ ...values, productId: product.id, userId })
    .onConflictDoUpdate({ target: [reviews.productId, reviews.userId], set: { ...values, updatedAt: new Date() } })
    .returning()
  // A previously approved review now pending must leave the public average.
  await refreshProductRating(product.id)
  return { ...toPublic(row!), status: row!.status }
}

export async function getMyReviewForProduct(userId: string, productSlug: string) {
  const product = await publishedProductBySlug(productSlug)
  const row = await useAppContext().db.query.reviews.findFirst({ where: and(eq(reviews.productId, product.id), eq(reviews.userId, userId)) })
  return row ? { ...toPublic(row), status: row.status } : null
}

export async function listProductReviews(productSlug: string, page: number, perPage: number) {
  const { db } = useAppContext()
  const product = await publishedProductBySlug(productSlug)
  const where = and(eq(reviews.productId, product.id), eq(reviews.status, 'approved'))
  const [rows, dist] = await Promise.all([
    db.select().from(reviews).where(where).orderBy(desc(reviews.createdAt)).limit(perPage).offset((page - 1) * perPage),
    db.select({ rating: reviews.rating, n: count() }).from(reviews).where(where).groupBy(reviews.rating),
  ])
  const distribution: RatingSummary['distribution'] = [0, 0, 0, 0, 0]
  for (const d of dist) distribution[d.rating - 1] = d.n
  const total = distribution.reduce((a, b) => a + b, 0)
  const summary: RatingSummary = { average: product.ratingAverage, count: total, distribution }
  return { data: rows.map(toPublic), total, summary }
}

async function withProducts(rows: ReviewRow[]) {
  const ids = [...new Set(rows.map(r => r.productId))]
  const productRows = ids.length
    ? await useAppContext().db.select({ id: products.id, name: products.name, slug: products.slug }).from(products).where(inArray(products.id, ids))
    : []
  const byId = new Map(productRows.map(p => [p.id, p]))
  return rows.map((r): MyReview => ({
    ...toPublic(r),
    status: r.status,
    productId: r.productId,
    productName: byId.get(r.productId)?.name ?? '',
    productSlug: byId.get(r.productId)?.slug ?? '',
  }))
}

export async function listMyReviews(userId: string) {
  const rows = await useAppContext().db.select().from(reviews).where(eq(reviews.userId, userId)).orderBy(desc(reviews.updatedAt))
  return withProducts(rows)
}

export async function deleteMyReview(userId: string, reviewId: string) {
  const [row] = await useAppContext().db.delete(reviews).where(and(eq(reviews.id, reviewId), eq(reviews.userId, userId))).returning()
  if (!row) throw new AppError('NOT_FOUND')
  await refreshProductRating(row.productId)
}

export async function listAdminReviews(query: { status?: ReviewStatus, page: number, perPage: number }) {
  const { db } = useAppContext()
  const where = query.status ? eq(reviews.status, query.status) : undefined
  const [rows, [total]] = await Promise.all([
    db.select({ review: reviews, phone: users.phone }).from(reviews).leftJoin(users, eq(reviews.userId, users.id))
      .where(where).orderBy(desc(reviews.createdAt)).limit(query.perPage).offset((query.page - 1) * query.perPage),
    db.select({ n: count() }).from(reviews).where(where),
  ])
  const enriched = await withProducts(rows.map(r => r.review))
  const data: AdminReview[] = enriched.map((r, i) => ({ ...r, userPhone: rows[i]!.phone }))
  return { data, total: total?.n ?? 0 }
}

export async function moderateReview(reviewId: string, status: 'approved' | 'rejected', moderatorId: string) {
  const [row] = await useAppContext().db.update(reviews)
    .set({ status, moderatedBy: moderatorId, moderatedAt: new Date() })
    .where(eq(reviews.id, reviewId)).returning()
  if (!row) throw new AppError('NOT_FOUND')
  await refreshProductRating(row.productId)
}

export async function deleteReview(reviewId: string) {
  const [row] = await useAppContext().db.delete(reviews).where(eq(reviews.id, reviewId)).returning()
  if (!row) throw new AppError('NOT_FOUND')
  await refreshProductRating(row.productId)
}

export async function pendingReviewCount() {
  const [row] = await useAppContext().db.select({ n: count() }).from(reviews).where(eq(reviews.status, 'pending'))
  return row?.n ?? 0
}
