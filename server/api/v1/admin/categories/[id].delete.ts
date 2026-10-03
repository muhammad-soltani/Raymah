import { deleteCategory } from '~~/server/services/category'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'category.manage')
  await deleteCategory(parseIntParam(event, 'id'))
  return ok(null)
})
