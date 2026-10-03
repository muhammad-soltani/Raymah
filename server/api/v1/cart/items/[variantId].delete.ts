import { getCart, removeFromCart } from '~~/server/services/cart'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  await removeFromCart(user.id, parseUuidParam(event, 'variantId'))
  return ok(await getCart(user.id))
})
