import { getPublishedPost, relatedPosts } from '~~/server/services/blog'
import { blogPosts } from '~~/server/db/schema'
import { eq } from 'drizzle-orm'

export default defineApiHandler(async (event) => {
  const post = await getPublishedPost(decodeURIComponent(getRouterParam(event, 'slug') ?? ''))
  if (!post) throw new AppError('NOT_FOUND', 'مقاله پیدا نشد.')
  const row = await useAppContext().db.query.blogPosts.findFirst({ where: eq(blogPosts.id, post.id), columns: { categoryId: true } })
  return ok({ post, related: await relatedPosts(post.id, row?.categoryId ?? null) })
})
