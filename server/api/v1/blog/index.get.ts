import { blogListQuerySchema } from '#shared/schemas/content'
import { listPublishedPosts } from '~~/server/services/blog'

export default defineApiHandler(async (event) => {
  const query = parseQuery(event, blogListQuerySchema)
  const { data, total, category, notFound } = await listPublishedPosts(query)
  if (notFound) throw new AppError('NOT_FOUND', 'دسته پیدا نشد.')
  return { data, meta: { page: query.page, perPage: query.perPage, total, category } }
})
