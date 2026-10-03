import { deleteAdminPage } from '~~/server/services/page'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'blog.manage')
  await deleteAdminPage(parseIntParam(event, 'id'))
  return ok(null)
})
