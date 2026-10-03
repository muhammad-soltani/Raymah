import { categoryReorderSchema } from '#shared/schemas/catalog'
import { reorderCategories } from '~~/server/services/category'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'category.manage')
  const { ids } = await parseBody(event, categoryReorderSchema)
  await reorderCategories(ids)
  return ok(null)
})
