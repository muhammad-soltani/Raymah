import { categoryInputSchema } from '#shared/schemas/catalog'
import { updateCategory } from '~~/server/services/category'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'category.manage')
  const id = parseIntParam(event, 'id')
  const input = await parseBody(event, categoryInputSchema)
  return ok(await updateCategory(id, input))
})
