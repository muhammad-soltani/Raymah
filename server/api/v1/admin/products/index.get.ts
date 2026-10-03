import { adminProductListQuerySchema } from '#shared/schemas/catalog'
import { listAdminProducts } from '~~/server/services/product'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'product.manage')
  const query = parseQuery(event, adminProductListQuerySchema)
  const { data, total } = await listAdminProducts(query)
  return paginated(data, { page: query.page, perPage: query.perPage, total })
})
