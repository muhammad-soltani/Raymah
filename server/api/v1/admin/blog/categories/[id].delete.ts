import { deleteBlogCategory } from '~~/server/services/blog'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'blog.manage')
  await deleteBlogCategory(parseIntParam(event, 'id'))
  return ok(null)
})
