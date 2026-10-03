import { deleteMyReview } from '~~/server/services/review'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  await deleteMyReview(user.id, parseUuidParam(event, 'id'))
  return ok(null)
})
