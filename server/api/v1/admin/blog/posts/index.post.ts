import { blogPostInputSchema } from '#shared/schemas/content'
import { getAdminPost, saveAdminPost } from '~~/server/services/blog'

export default defineApiHandler(async (event) => {
  const { user } = await requirePermission(event, 'blog.manage')
  const input = await parseBody(event, blogPostInputSchema)
  setResponseStatus(event, 201)
  return ok(await getAdminPost(await saveAdminPost(null, input, user.id)))
})
