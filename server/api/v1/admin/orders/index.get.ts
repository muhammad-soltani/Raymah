import { adminOrderListQuerySchema } from '#shared/schemas/commerce'
import { listAdminOrders } from '~~/server/services/order'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'order.view')
  const query = parseQuery(event, adminOrderListQuerySchema)
  const { data, total } = await listAdminOrders(query)
  return paginated(data, { page: query.page, perPage: query.perPage, total })
})
