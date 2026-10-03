import { orderStatusChangeSchema } from '#shared/schemas/commerce'
import { changeOrderStatus, getAdminOrder } from '~~/server/services/order'

/** Moves an order along its lifecycle; invalid transitions are rejected by the state machine. */
export default defineApiHandler(async (event) => {
  const { user } = await requirePermission(event, 'order.manage')
  const id = parseUuidParam(event, 'id')
  const { status, note, trackingCode } = await parseBody(event, orderStatusChangeSchema)
  await changeOrderStatus(id, status, { note, trackingCode, by: user.id })
  return ok(await getAdminOrder(id))
})
