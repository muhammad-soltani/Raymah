import { reviewModerationSchema } from '#shared/schemas/content'
import { moderateReview } from '~~/server/services/review'

export default defineApiHandler(async (event) => {
  const { user } = await requirePermission(event, 'review.moderate')
  const { status } = await parseBody(event, reviewModerationSchema)
  await moderateReview(parseUuidParam(event, 'id'), status, user.id)
  return ok(null)
})
