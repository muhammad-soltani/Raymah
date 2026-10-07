import { discountCodeInputSchema } from '#shared/schemas/admin'
import { createDiscountCode } from '~~/server/services/discount'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'discount.manage')
  const input = await parseBody(event, discountCodeInputSchema)
  setResponseStatus(event, 201)
  return ok(await createDiscountCode(input))
})
