import { discountCodeInputSchema } from '#shared/schemas/admin'
import { updateDiscountCode } from '~~/server/services/discount'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'discount.manage')
  const input = await parseBody(event, discountCodeInputSchema)
  return ok(await updateDiscountCode(parseIntParam(event, 'id'), input))
})
