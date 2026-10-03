import { categoryInputSchema } from '#shared/schemas/catalog'
import { createCategory } from '~~/server/services/category'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'category.manage')
  const input = await parseBody(event, categoryInputSchema)
  setResponseStatus(event, 201)
  return ok(await createCategory(input))
})
