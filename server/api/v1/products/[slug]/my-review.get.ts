import { getMyReviewForProduct } from '~~/server/services/review'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  return ok(await getMyReviewForProduct(user.id, decodeURIComponent(getRouterParam(event, 'slug') ?? '')))
})
