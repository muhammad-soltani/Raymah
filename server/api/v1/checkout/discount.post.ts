import { discountQuoteSchema } from '#shared/schemas/commerce'
import { quoteDiscount } from '~~/server/services/discount'

/** Checks a discount code against the signed-in customer's cart and returns the new totals. */
export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const { code } = await parseBody(event, discountQuoteSchema)
  return ok(await quoteDiscount(user.id, code))
})
