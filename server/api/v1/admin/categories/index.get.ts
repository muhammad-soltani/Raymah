import { listAdminCategories } from '~~/server/services/category'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'category.manage')
  return ok(await listAdminCategories())
})
