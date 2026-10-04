import { count, eq } from 'drizzle-orm'
import { orders } from '~~/server/db/schema'
import { newContactCount } from '~~/server/services/contact'
import { pendingCardReviewCount } from '~~/server/services/order'
import { pendingReviewCount } from '~~/server/services/review'

/** Counts of items waiting for an admin, shown as sidebar badges (only what the user may see). */
export default defineApiHandler(async (event) => {
  const { user } = await requirePermission(event, 'admin.access')
  const can = (p: Parameters<typeof user.permissions.includes>[0]) => user.permissions.includes(p)
  const [[paid], cardReviews] = can('order.view')
    ? await Promise.all([useAppContext().db.select({ n: count() }).from(orders).where(eq(orders.status, 'paid')), pendingCardReviewCount()])
    : [[{ n: 0 }], 0]
  return ok({
    // Paid orders to process plus card-to-card transfers to confirm.
    ordersToProcess: (paid?.n ?? 0) + cardReviews,
    cardReviews,
    pendingReviews: can('review.moderate') ? await pendingReviewCount() : 0,
    newMessages: can('contact.manage') ? await newContactCount() : 0,
  })
})
