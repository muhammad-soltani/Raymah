import { listMyReviews } from '~~/server/services/review'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  return ok(await listMyReviews(user.id))
})
