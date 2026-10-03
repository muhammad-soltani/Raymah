import { asc, and, eq } from 'drizzle-orm'
import type { PageInput } from '#shared/schemas/content'
import type { AdminPage, PageData } from '#shared/types/content'
import { slugify } from '#shared/utils/text'
import { pages } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { isUniqueViolation } from '../utils/db-errors'
import { renderMarkdown } from './markdown'

/** Pages the storefront links to directly; they can be edited but not deleted or renamed. */
export const SYSTEM_PAGES = ['about'] as const

type PageRow = typeof pages.$inferSelect

const toPublic = (p: PageRow): PageData => ({
  id: p.id, slug: p.slug, title: p.title, contentHtml: p.contentHtml,
  seoTitle: p.seoTitle, seoDescription: p.seoDescription, updatedAt: p.updatedAt.toISOString(),
})

const toAdmin = (p: PageRow): AdminPage => ({ ...toPublic(p), content: p.content, isPublished: p.isPublished })

export async function getPublishedPage(slug: string) {
  const row = await useAppContext().db.query.pages.findFirst({ where: and(eq(pages.slug, slug), eq(pages.isPublished, true)) })
  return row ? toPublic(row) : null
}

export async function listAdminPages() {
  return (await useAppContext().db.select().from(pages).orderBy(asc(pages.id))).map(toAdmin)
}

export async function getAdminPage(id: number) {
  const row = await useAppContext().db.query.pages.findFirst({ where: eq(pages.id, id) })
  if (!row) throw new AppError('NOT_FOUND')
  return toAdmin(row)
}

export async function saveAdminPage(id: number | null, input: PageInput) {
  const { db } = useAppContext()
  const existing = id ? await db.query.pages.findFirst({ where: eq(pages.id, id) }) : undefined
  if (id && !existing) throw new AppError('NOT_FOUND')
  const system = existing && (SYSTEM_PAGES as readonly string[]).includes(existing.slug)

  const values = {
    title: input.title,
    slug: system ? existing.slug : input.slug || slugify(input.title),
    content: input.content,
    contentHtml: renderMarkdown(input.content),
    isPublished: system ? true : input.isPublished,
    seoTitle: input.seoTitle,
    seoDescription: input.seoDescription,
  }
  try {
    const [row] = existing
      ? await db.update(pages).set(values).where(eq(pages.id, existing.id)).returning()
      : await db.insert(pages).values(values).returning()
    return toAdmin(row!)
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError('CONFLICT', 'این نامک قبلاً استفاده شده است.', { slug: 'این نامک قبلاً استفاده شده است.' })
    throw error
  }
}

export async function deleteAdminPage(id: number) {
  const { db } = useAppContext()
  const row = await db.query.pages.findFirst({ where: eq(pages.id, id) })
  if (!row) throw new AppError('NOT_FOUND')
  if ((SYSTEM_PAGES as readonly string[]).includes(row.slug)) throw new AppError('CONFLICT', 'این صفحه در سایت استفاده می‌شود و قابل حذف نیست.')
  await db.delete(pages).where(eq(pages.id, id))
}
