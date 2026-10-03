import { getAdminPost } from '~~/server/services/blog'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'blog.manage')
  return ok(await getAdminPost(parseUuidParam(event, 'id')))
})
