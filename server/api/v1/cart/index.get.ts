import { getCart } from '~~/server/services/cart'

/** The signed-in user's cart, re-validated against current stock and prices. */
export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  return ok(await getCart(user.id))
})
