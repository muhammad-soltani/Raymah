import { deleteAdminPost } from '~~/server/services/blog'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'blog.manage')
  await deleteAdminPost(parseUuidParam(event, 'id'))
  return ok(null)
})
