import { blogPostInputSchema } from '#shared/schemas/content'
import { getAdminPost, saveAdminPost } from '~~/server/services/blog'

export default defineApiHandler(async (event) => {
  const { user } = await requirePermission(event, 'blog.manage')
  const id = parseUuidParam(event, 'id')
  const input = await parseBody(event, blogPostInputSchema)
  await saveAdminPost(id, input, user.id)
  return ok(await getAdminPost(id))
})
