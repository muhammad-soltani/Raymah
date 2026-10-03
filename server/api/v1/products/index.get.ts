import { productListQuerySchema } from '#shared/schemas/catalog'
import { listProducts } from '~~/server/services/catalog'

/** Published products with search (?q), filters (?category, ?tag, ?v, ?minPrice, ?maxPrice, ?inStock), ?sort and paging. */
export default defineApiHandler(async (event) => {
  const query = parseQuery(event, productListQuerySchema)
  const { data, total, notFound } = await listProducts(query)
  if (notFound) throw new AppError('NOT_FOUND', 'دسته‌بندی پیدا نشد.')
  return paginated(data, { page: query.page, perPage: query.perPage, total })
})
