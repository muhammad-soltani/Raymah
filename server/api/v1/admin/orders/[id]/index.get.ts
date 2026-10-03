import { getAdminOrder } from '~~/server/services/order'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'order.view')
  return ok(await getAdminOrder(parseUuidParam(event, 'id')))
})
