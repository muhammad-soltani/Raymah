import { blogCategoryInputSchema } from '#shared/schemas/content'
import { saveBlogCategory } from '~~/server/services/blog'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'blog.manage')
  const input = await parseBody(event, blogCategoryInputSchema)
  setResponseStatus(event, 201)
  return ok(await saveBlogCategory(null, input))
})
