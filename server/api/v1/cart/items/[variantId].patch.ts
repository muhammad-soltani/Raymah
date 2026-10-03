import { cartUpdateSchema } from '#shared/schemas/commerce'
import { getCart, setCartQuantity } from '~~/server/services/cart'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const { quantity } = await parseBody(event, cartUpdateSchema)
  await setCartQuantity(user.id, parseUuidParam(event, 'variantId'), quantity)
  return ok(await getCart(user.id))
})
