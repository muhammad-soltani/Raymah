import { retryPayment } from '~~/server/services/order'

/** Starts a new payment attempt for an order that is still awaiting payment. */
export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  return ok(await retryPayment(user.id, parseUuidParam(event, 'id')))
})
