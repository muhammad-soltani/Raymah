import { attributeInputSchema } from '#shared/schemas/catalog'
import { createAttribute } from '~~/server/services/attribute'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'product.manage')
  const input = await parseBody(event, attributeInputSchema)
  setResponseStatus(event, 201)
  return ok(await createAttribute(input))
})
