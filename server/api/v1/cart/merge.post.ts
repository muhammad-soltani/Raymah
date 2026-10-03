import { guestCartSchema } from '#shared/schemas/commerce'
import { getCart, mergeGuestCart } from '~~/server/services/cart'

/** After login: moves the browser (guest) cart into the account. */
export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const { items } = await parseBody(event, guestCartSchema)
  await mergeGuestCart(user.id, items)
  return ok(await getCart(user.id))
})
