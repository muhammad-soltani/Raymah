import { adminReviewListQuerySchema } from '#shared/schemas/content'
import { listAdminReviews } from '~~/server/services/review'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'review.moderate')
  const query = parseQuery(event, adminReviewListQuerySchema)
  const { data, total } = await listAdminReviews(query)
  return paginated(data, { page: query.page, perPage: query.perPage, total })
})
