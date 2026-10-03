import { blogCategoryInputSchema } from '#shared/schemas/content'
import { saveBlogCategory } from '~~/server/services/blog'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'blog.manage')
  const input = await parseBody(event, blogCategoryInputSchema)
  return ok(await saveBlogCategory(parseIntParam(event, 'id'), input))
})
