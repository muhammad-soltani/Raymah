import { z } from 'zod'
import { getFilterFacets } from '~~/server/services/catalog'

/** Available filter values (with counts) and price range, optionally within ?category. */
export default defineApiHandler(async (event) => {
  const { category } = parseQuery(event, z.object({ category: z.string().trim().max(80).optional() }))
  return ok(await getFilterFacets(category))
})
