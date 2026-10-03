import { attributeInputSchema } from '#shared/schemas/catalog'
import { updateAttribute } from '~~/server/services/attribute'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'product.manage')
  const input = await parseBody(event, attributeInputSchema)
  return ok(await updateAttribute(parseIntParam(event, 'id'), input))
})
