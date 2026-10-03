import { reviewInputSchema } from '#shared/schemas/content'
import { submitReview } from '~~/server/services/review'

/** Creates or edits the signed-in user's review; it waits for moderation before showing. */
export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const input = await parseBody(event, reviewInputSchema)
  return ok(await submitReview(user.id, decodeURIComponent(getRouterParam(event, 'slug') ?? ''), input))
})
