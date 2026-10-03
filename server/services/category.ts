import { asc, count, eq, inArray } from 'drizzle-orm'
import type { CategoryInput } from '#shared/schemas/catalog'
import type { AdminCategory, CategoryNode, CategoryPage, CategorySummary } from '#shared/types/catalog'
import { slugify } from '#shared/utils/text'
import { categories, media, products } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { isUniqueViolation } from '../utils/db-errors'
import { toMediaAsset } from './media'

const MAX_DEPTH = 3

type CategoryRow = typeof categories.$inferSelect

/** The category table is small; load it whole and work with it in memory. */
async function loadAll() {
  const { db } = useAppContext()
  const rows = await db.select({ category: categories, image: media })
    .from(categories).leftJoin(media, eq(categories.imageId, media.id))
    .orderBy(asc(categories.sortOrder), asc(categories.id))
  return rows
}

function toSummary(row: { category: CategoryRow, image: typeof media.$inferSelect | null }): CategorySummary {
  return {
    id: row.category.id,
    name: row.category.name,
    slug: row.category.slug,
    parentId: row.category.parentId,
    image: row.image ? toMediaAsset(row.image, row.category.name) : null,
  }
}

/** Published categories as a tree. A hidden parent hides its whole branch. */
export async function getCategoryTree(): Promise<CategoryNode[]> {
  const rows = (await loadAll()).filter(r => r.category.isPublished)
  const nodes = new Map<number, CategoryNode>(rows.map(r => [r.category.id, { ...toSummary(r), children: [] }]))
  const roots: CategoryNode[] = []
  for (const node of nodes.values()) {
    if (node.parentId === null) roots.push(node)
    else nodes.get(node.parentId)?.children.push(node)
  }
  return roots
}

/** A published category with its ancestors; null if missing or hidden (incl. hidden ancestor). */
export async function getCategoryPage(slug: string): Promise<CategoryPage | null> {
  const rows = await loadAll()
  const byId = new Map(rows.map(r => [r.category.id, r]))
  const row = rows.find(r => r.category.slug === slug)
  if (!row) return null

  const chain: CategoryRow[] = []
  for (let cur: CategoryRow | undefined = row.category; cur; cur = cur.parentId ? byId.get(cur.parentId)?.category : undefined) {
    if (!cur.isPublished) return null
    chain.unshift(cur)
  }

  return {
    ...toSummary(row),
    description: row.category.description,
    seoTitle: row.category.seoTitle,
    seoDescription: row.category.seoDescription,
    breadcrumbs: chain.map(c => ({ name: c.name, slug: c.slug })),
    children: rows.filter(r => r.category.parentId === row.category.id && r.category.isPublished).map(toSummary),
  }
}

/** The category and all of its descendants (used so a parent category lists its children's products). */
export async function getDescendantIds(categoryId: number): Promise<number[]> {
  const rows = await useAppContext().db.select({ id: categories.id, parentId: categories.parentId }).from(categories)
  const result = [categoryId]
  for (let i = 0; i < result.length; i++) {
    for (const r of rows) if (r.parentId === result[i]) result.push(r.id)
  }
  return result
}

export async function listAdminCategories(): Promise<AdminCategory[]> {
  const { db } = useAppContext()
  const [rows, counts] = await Promise.all([
    loadAll(),
    db.select({ categoryId: products.categoryId, n: count() }).from(products).groupBy(products.categoryId),
  ])
  const countById = new Map(counts.map(c => [c.categoryId, c.n]))
  return rows.map(r => ({
    ...toSummary(r),
    description: r.category.description,
    isPublished: r.category.isPublished,
    sortOrder: r.category.sortOrder,
    seoTitle: r.category.seoTitle,
    seoDescription: r.category.seoDescription,
    productCount: countById.get(r.category.id) ?? 0,
  }))
}

async function assertValidParent(id: number | null, parentId: number | null) {
  if (parentId === null) return
  const rows = await useAppContext().db.select({ id: categories.id, parentId: categories.parentId }).from(categories)
  const byId = new Map(rows.map(r => [r.id, r]))
  if (!byId.has(parentId)) throw new AppError('VALIDATION_ERROR', undefined, { parentId: 'دسته والد پیدا نشد.' })

  let depth = 1
  for (let cur = byId.get(parentId); cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) {
    if (cur.id === id) throw new AppError('VALIDATION_ERROR', undefined, { parentId: 'یک دسته نمی‌تواند زیرمجموعه خودش باشد.' })
    depth++
  }
  if (depth > MAX_DEPTH) throw new AppError('VALIDATION_ERROR', undefined, { parentId: `حداکثر ${MAX_DEPTH} سطح دسته‌بندی مجاز است.` })
}

const slugTaken = () => new AppError('CONFLICT', 'این نامک قبلاً استفاده شده است.', { slug: 'این نامک قبلاً استفاده شده است.' })

export async function createCategory(input: CategoryInput) {
  await assertValidParent(null, input.parentId)
  const { db } = useAppContext()
  const [last] = await db.select({ n: count() }).from(categories)
  try {
    const [row] = await db.insert(categories).values({
      ...input,
      slug: input.slug || slugify(input.name),
      sortOrder: last?.n ?? 0,
    }).returning()
    return row!
  } catch (error) {
    if (isUniqueViolation(error)) throw slugTaken()
    throw error
  }
}

export async function updateCategory(id: number, input: CategoryInput) {
  await assertValidParent(id, input.parentId)
  try {
    const [row] = await useAppContext().db.update(categories)
      .set({ ...input, slug: input.slug || slugify(input.name) })
      .where(eq(categories.id, id)).returning()
    if (!row) throw new AppError('NOT_FOUND')
    return row
  } catch (error) {
    if (isUniqueViolation(error)) throw slugTaken()
    throw error
  }
}

/** Products in the category become uncategorized; categories with children cannot be deleted. */
export async function deleteCategory(id: number) {
  const { db } = useAppContext()
  const [children] = await db.select({ n: count() }).from(categories).where(eq(categories.parentId, id))
  if ((children?.n ?? 0) > 0) throw new AppError('CONFLICT', 'این دسته زیرمجموعه دارد. ابتدا زیرمجموعه‌ها را جابه‌جا یا حذف کنید.')
  const deleted = await db.delete(categories).where(eq(categories.id, id)).returning({ id: categories.id })
  if (!deleted.length) throw new AppError('NOT_FOUND')
}

/** Sets sort order to the given sequence (ids not listed keep their order). */
export async function reorderCategories(ids: number[]) {
  const { db } = useAppContext()
  await db.transaction(async (tx) => {
    const existing = await tx.select({ id: categories.id }).from(categories).where(inArray(categories.id, ids))
    if (existing.length !== new Set(ids).size) throw new AppError('VALIDATION_ERROR', 'برخی دسته‌ها پیدا نشدند.')
    for (const [index, id] of ids.entries()) {
      await tx.update(categories).set({ sortOrder: index }).where(eq(categories.id, id))
    }
  })
}
