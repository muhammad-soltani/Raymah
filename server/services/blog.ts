import { and, asc, count, desc, eq, ilike, inArray, ne, or, sql } from 'drizzle-orm'
import type { BlogCategoryInput, BlogPostInput } from '#shared/schemas/content'
import type { AdminBlogPost, AdminBlogPostRow, BlogCategory, BlogPostCard, BlogPostDetail } from '#shared/types/content'
import { slugify } from '#shared/utils/text'
import { blogCategories, blogPosts, blogPostTags, media, tags, users } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { isUniqueViolation } from '../utils/db-errors'
import { plainExcerpt, readingMinutes, renderMarkdown } from './markdown'
import { toMediaAsset } from './media'

type PostRow = typeof blogPosts.$inferSelect
const published = eq(blogPosts.status, 'published')
const slugTaken = () => new AppError('CONFLICT', 'این نامک قبلاً استفاده شده است.', { slug: 'این نامک قبلاً استفاده شده است.' })

// ---------- categories ----------

export async function listBlogCategories(): Promise<BlogCategory[]> {
  const { db } = useAppContext()
  const [cats, counts] = await Promise.all([
    db.select().from(blogCategories).orderBy(asc(blogCategories.sortOrder), asc(blogCategories.id)),
    db.select({ categoryId: blogPosts.categoryId, n: count() }).from(blogPosts).where(published).groupBy(blogPosts.categoryId),
  ])
  const byId = new Map(counts.map(c => [c.categoryId, c.n]))
  return cats.map(c => ({ id: c.id, name: c.name, slug: c.slug, description: c.description, postCount: byId.get(c.id) ?? 0 }))
}

export async function saveBlogCategory(id: number | null, input: BlogCategoryInput) {
  const { db } = useAppContext()
  const values = { name: input.name, slug: input.slug || slugify(input.name), description: input.description }
  try {
    if (id === null) return (await db.insert(blogCategories).values(values).returning())[0]!
    const [row] = await db.update(blogCategories).set(values).where(eq(blogCategories.id, id)).returning()
    if (!row) throw new AppError('NOT_FOUND')
    return row
  } catch (error) {
    if (isUniqueViolation(error)) throw slugTaken()
    throw error
  }
}

/** Posts in the category become uncategorized. */
export async function deleteBlogCategory(id: number) {
  const deleted = await useAppContext().db.delete(blogCategories).where(eq(blogCategories.id, id)).returning({ id: blogCategories.id })
  if (!deleted.length) throw new AppError('NOT_FOUND')
}

// ---------- public ----------

async function toCards(rows: PostRow[]): Promise<BlogPostCard[]> {
  const { db } = useAppContext()
  const coverIds = [...new Set(rows.map(r => r.coverImageId).filter((x): x is string => !!x))]
  const catIds = [...new Set(rows.map(r => r.categoryId).filter((x): x is number => !!x))]
  const [covers, cats] = await Promise.all([
    coverIds.length ? db.select().from(media).where(inArray(media.id, coverIds)) : [],
    catIds.length ? db.select().from(blogCategories).where(inArray(blogCategories.id, catIds)) : [],
  ])
  const coverById = new Map(covers.map(m => [m.id, m]))
  const catById = new Map(cats.map(c => [c.id, c]))
  return rows.map((r) => {
    const cover = r.coverImageId ? coverById.get(r.coverImageId) : undefined
    const cat = r.categoryId ? catById.get(r.categoryId) : undefined
    return {
      id: r.id,
      title: r.title,
      slug: r.slug,
      excerpt: r.excerpt ?? plainExcerpt(r.content),
      cover: cover ? toMediaAsset(cover, cover.alt ?? r.title) : null,
      category: cat ? { name: cat.name, slug: cat.slug } : null,
      publishedAt: (r.publishedAt ?? r.createdAt).toISOString(),
      readingMinutes: r.readingMinutes,
    }
  })
}

export async function listPublishedPosts(query: { category?: string, tag?: string, page: number, perPage: number }) {
  const { db } = useAppContext()
  const conditions = [published]
  let category: BlogCategory | undefined
  if (query.category) {
    category = (await listBlogCategories()).find(c => c.slug === query.category)
    if (!category) return { data: [], total: 0, category: null, notFound: true }
    conditions.push(eq(blogPosts.categoryId, category.id))
  }
  if (query.tag) {
    conditions.push(sql`exists (select 1 from ${blogPostTags} join ${tags} on ${tags.id} = ${blogPostTags.tagId}
      where ${blogPostTags.postId} = ${blogPosts.id} and ${tags.slug} = ${query.tag})`)
  }
  const where = and(...conditions)
  const [rows, [total]] = await Promise.all([
    db.select().from(blogPosts).where(where).orderBy(desc(blogPosts.publishedAt)).limit(query.perPage).offset((query.page - 1) * query.perPage),
    db.select({ n: count() }).from(blogPosts).where(where),
  ])
  return { data: await toCards(rows), total: total?.n ?? 0, category: category ?? null, notFound: false }
}

export async function getPublishedPost(slug: string): Promise<BlogPostDetail | null> {
  const { db } = useAppContext()
  const [row] = await db.select({ post: blogPosts, authorFirst: users.firstName, authorLast: users.lastName })
    .from(blogPosts).leftJoin(users, eq(blogPosts.authorId, users.id))
    .where(and(eq(blogPosts.slug, slug), published))
  if (!row) return null
  const [[card], tagRows] = await Promise.all([
    toCards([row.post]),
    db.select({ name: tags.name, slug: tags.slug }).from(blogPostTags).innerJoin(tags, eq(blogPostTags.tagId, tags.id)).where(eq(blogPostTags.postId, row.post.id)),
  ])
  return {
    ...card!,
    contentHtml: row.post.contentHtml,
    tags: tagRows,
    authorName: [row.authorFirst, row.authorLast].filter(Boolean).join(' ') || null,
    seoTitle: row.post.seoTitle,
    seoDescription: row.post.seoDescription,
    updatedAt: row.post.updatedAt.toISOString(),
  }
}

export async function relatedPosts(postId: string, categoryId: number | null, limit = 3) {
  const rows = await useAppContext().db.select().from(blogPosts)
    .where(and(published, ne(blogPosts.id, postId), categoryId ? eq(blogPosts.categoryId, categoryId) : undefined))
    .orderBy(desc(blogPosts.publishedAt)).limit(limit)
  return toCards(rows)
}

// ---------- admin ----------

export async function listAdminPosts(query: { q?: string, status?: 'draft' | 'published', page: number, perPage: number }) {
  const { db } = useAppContext()
  const where = and(
    query.status ? eq(blogPosts.status, query.status) : undefined,
    query.q ? or(ilike(blogPosts.title, `%${query.q}%`), ilike(blogPosts.slug, `%${query.q}%`)) : undefined,
  )
  const [rows, [total]] = await Promise.all([
    db.select({ post: blogPosts, categoryName: blogCategories.name }).from(blogPosts)
      .leftJoin(blogCategories, eq(blogPosts.categoryId, blogCategories.id))
      .where(where).orderBy(desc(blogPosts.updatedAt)).limit(query.perPage).offset((query.page - 1) * query.perPage),
    db.select({ n: count() }).from(blogPosts).where(where),
  ])
  const data: AdminBlogPostRow[] = rows.map(r => ({
    id: r.post.id, title: r.post.title, slug: r.post.slug, status: r.post.status, categoryName: r.categoryName,
    publishedAt: r.post.publishedAt?.toISOString() ?? null, updatedAt: r.post.updatedAt.toISOString(),
  }))
  return { data, total: total?.n ?? 0 }
}

export async function getAdminPost(id: string): Promise<AdminBlogPost> {
  const { db } = useAppContext()
  const post = await db.query.blogPosts.findFirst({ where: eq(blogPosts.id, id) })
  if (!post) throw new AppError('NOT_FOUND')
  const [cover, tagRows] = await Promise.all([
    post.coverImageId ? db.query.media.findFirst({ where: eq(media.id, post.coverImageId) }) : undefined,
    db.select({ name: tags.name }).from(blogPostTags).innerJoin(tags, eq(blogPostTags.tagId, tags.id)).where(eq(blogPostTags.postId, id)),
  ])
  return {
    id: post.id, title: post.title, slug: post.slug, excerpt: post.excerpt, content: post.content,
    cover: cover ? toMediaAsset(cover) : null, categoryId: post.categoryId, tags: tagRows.map(t => t.name),
    status: post.status, seoTitle: post.seoTitle, seoDescription: post.seoDescription,
  }
}

async function uniquePostSlug(base: string, excludeId: string | null) {
  const root = base || 'post'
  const taken = new Set((await useAppContext().db.select({ slug: blogPosts.slug }).from(blogPosts)
    .where(and(or(eq(blogPosts.slug, root), ilike(blogPosts.slug, `${root}-%`)), excludeId ? ne(blogPosts.id, excludeId) : undefined)))
    .map(r => r.slug))
  if (!taken.has(root)) return root
  for (let i = 2; ; i++) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`
}

export async function saveAdminPost(id: string | null, input: BlogPostInput, authorId: string): Promise<string> {
  const { db } = useAppContext()
  if (input.categoryId && !await db.query.blogCategories.findFirst({ where: eq(blogCategories.id, input.categoryId) })) {
    throw new AppError('VALIDATION_ERROR', undefined, { categoryId: 'دسته پیدا نشد.' })
  }
  if (input.coverImageId && !await db.query.media.findFirst({ where: eq(media.id, input.coverImageId) })) {
    throw new AppError('VALIDATION_ERROR', undefined, { coverImageId: 'تصویر پیدا نشد.' })
  }
  const existing = id ? await db.query.blogPosts.findFirst({ where: eq(blogPosts.id, id) }) : undefined
  if (id && !existing) throw new AppError('NOT_FOUND')

  const values = {
    title: input.title,
    slug: input.slug || await uniquePostSlug(slugify(input.title), id),
    excerpt: input.excerpt,
    content: input.content,
    contentHtml: renderMarkdown(input.content),
    readingMinutes: readingMinutes(input.content),
    coverImageId: input.coverImageId,
    categoryId: input.categoryId,
    status: input.status,
    publishedAt: input.status === 'published' ? (existing?.publishedAt ?? new Date()) : existing?.publishedAt ?? null,
    seoTitle: input.seoTitle,
    seoDescription: input.seoDescription,
  }

  try {
    return await db.transaction(async (tx) => {
      const postId = existing
        ? (await tx.update(blogPosts).set(values).where(eq(blogPosts.id, existing.id)).returning({ id: blogPosts.id }))[0]!.id
        : (await tx.insert(blogPosts).values({ ...values, authorId }).returning({ id: blogPosts.id }))[0]!.id

      await tx.delete(blogPostTags).where(eq(blogPostTags.postId, postId))
      const bySlug = new Map<string, string>(input.tags.map((n): [string, string] => [slugify(n), n]).filter(([s]) => s))
      if (bySlug.size) {
        await tx.insert(tags).values([...bySlug].map(([slug, name]) => ({ slug, name }))).onConflictDoNothing()
        const tagRows = await tx.select({ id: tags.id }).from(tags).where(inArray(tags.slug, [...bySlug.keys()]))
        await tx.insert(blogPostTags).values(tagRows.map(t => ({ postId, tagId: t.id })))
      }
      return postId
    })
  } catch (error) {
    if (isUniqueViolation(error)) throw slugTaken()
    throw error
  }
}

export async function deleteAdminPost(id: string) {
  const deleted = await useAppContext().db.delete(blogPosts).where(eq(blogPosts.id, id)).returning({ id: blogPosts.id })
  if (!deleted.length) throw new AppError('NOT_FOUND')
}
