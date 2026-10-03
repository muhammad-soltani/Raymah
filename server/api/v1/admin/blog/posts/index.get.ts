import { adminBlogListQuerySchema } from '#shared/schemas/content'
import { listAdminPosts } from '~~/server/services/blog'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'blog.manage')
  const query = parseQuery(event, adminBlogListQuerySchema)
  const { data, total } = await listAdminPosts(query)
  return paginated(data, { page: query.page, perPage: query.perPage, total })
})
