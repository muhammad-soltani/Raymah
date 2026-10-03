import { orderListQuerySchema } from '#shared/schemas/commerce'
import { listUserOrders } from '~~/server/services/order'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const { page, perPage } = parseQuery(event, orderListQuerySchema)
  const { data, total } = await listUserOrders(user.id, page, perPage)
  return paginated(data, { page, perPage, total })
})
