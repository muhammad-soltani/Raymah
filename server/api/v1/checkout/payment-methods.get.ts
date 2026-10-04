import { getCart } from '~~/server/services/cart'
import { checkoutMethods } from '~~/server/services/payment-settings'

/** Payment methods for the signed-in customer's current cart (the amount comes from the server cart). */
export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const cart = await getCart(user.id)
  return ok(cart.lines.length ? await checkoutMethods(cart.total) : [])
})
