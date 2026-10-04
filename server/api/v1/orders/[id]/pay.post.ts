import { retryPaymentSchema } from '#shared/schemas/commerce'
import { retryPayment } from '~~/server/services/order'

/** Starts a new payment attempt for an order still awaiting payment, optionally with another method. */
export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const { paymentMethod } = retryPaymentSchema.parse((await readBody(event)) ?? {})
  return ok(await retryPayment(user.id, parseUuidParam(event, 'id'), paymentMethod))
})
