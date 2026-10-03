import { guestCartSchema } from '#shared/schemas/commerce'
import { priceLines } from '~~/server/services/cart'

/** Prices a guest's browser cart (no account needed, nothing is stored). */
export default defineApiHandler(async (event) => {
  const { items } = await parseBody(event, guestCartSchema)
  return ok(await priceLines(items))
})
