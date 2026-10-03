import { count, eq } from 'drizzle-orm'
import { orders } from '~~/server/db/schema'
import { newContactCount } from '~~/server/services/contact'
import { pendingReviewCount } from '~~/server/services/review'

/** Counts of items waiting for an admin, shown as sidebar badges (only what the user may see). */
export default defineApiHandler(async (event) => {
  const { user } = await requirePermission(event, 'admin.access')
  const can = (p: Parameters<typeof user.permissions.includes>[0]) => user.permissions.includes(p)
  const [paid] = can('order.view')
    ? await useAppContext().db.select({ n: count() }).from(orders).where(eq(orders.status, 'paid'))
    : [{ n: 0 }]
  return ok({
    ordersToProcess: paid?.n ?? 0,
    pendingReviews: can('review.moderate') ? await pendingReviewCount() : 0,
    newMessages: can('contact.manage') ? await newContactCount() : 0,
  })
})
