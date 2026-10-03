import { cartAddSchema } from '#shared/schemas/commerce'
import { addToCart, getCart } from '~~/server/services/cart'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const { variantId, quantity } = await parseBody(event, cartAddSchema)
  const result = await addToCart(user.id, variantId, quantity)
  return ok({ ...result, cart: await getCart(user.id) })
})
