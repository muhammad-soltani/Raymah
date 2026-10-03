import { deleteReview } from '~~/server/services/review'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'review.moderate')
  await deleteReview(parseUuidParam(event, 'id'))
  return ok(null)
})
