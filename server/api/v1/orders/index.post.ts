import { checkoutSchema } from '#shared/schemas/commerce'
import { createOrder } from '~~/server/services/order'

/** Checkout: creates an order from the cart, reserves stock, and returns the gateway URL. */
export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const input = await parseBody(event, checkoutSchema)
  setResponseStatus(event, 201)
  return ok(await createOrder(user.id, input))
})
