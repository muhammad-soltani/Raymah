import { reviewListQuerySchema } from '#shared/schemas/content'
import { listProductReviews } from '~~/server/services/review'

/** Approved reviews for a product, with the rating summary. */
export default defineApiHandler(async (event) => {
  const { page, perPage } = parseQuery(event, reviewListQuerySchema)
  const { data, total, summary } = await listProductReviews(decodeURIComponent(getRouterParam(event, 'slug') ?? ''), page, perPage)
  return { data, meta: { page, perPage, total, summary } }
})
