import { and, asc, count, desc, eq, ilike, inArray, notInArray, or, sql } from 'drizzle-orm'
import type { AdminProductListQuery, ProductInput } from '#shared/schemas/catalog'
import type { AdminProduct, AdminProductRow } from '#shared/types/catalog'
import { normalizeForSearch, slugify } from '#shared/utils/text'
import {
  categories, media, productAttributeValues, productImages, products, productTags,
  productVariants, tags, variantAttributeValues,
} from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { isUniqueViolation } from '../utils/db-errors'
import { resolveAttributeValues } from './attribute'
import { toMediaAsset } from './media'

type Db = ReturnType<typeof useAppContext>['db']
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

const effectivePrice = (v: { price: number, discountPrice: number | null }) => v.discountPrice ?? v.price

/**
 * Recomputes the denormalized listing fields (price range, stock, search text) from
 * variants and tags. Call after any change to a product's variants, stock, tags or name.
 */
export async function refreshProductAggregates(db: Db | Tx, productId: string) {
  const [product] = await db.select({ name: products.name, short: products.shortDescription, category: categories.name })
    .from(products).leftJoin(categories, eq(products.categoryId, categories.id))
    .where(eq(products.id, productId))
  if (!product) return

  const variants = await db.select().from(productVariants)
    .where(and(eq(productVariants.productId, productId), eq(productVariants.isActive, true)))
  const tagNames = await db.select({ name: tags.name }).from(productTags)
    .innerJoin(tags, eq(productTags.tagId, tags.id)).where(eq(productTags.productId, productId))

  const prices = variants.map(effectivePrice)
  const totalStock = variants.reduce((sum, v) => sum + v.stock, 0)
  const searchText = normalizeForSearch([
    product.name, product.short, product.category, ...tagNames.map(t => t.name), ...variants.map(v => v.sku),
  ].filter(Boolean).join(' '))

  await db.update(products).set({
    minPrice: prices.length ? Math.min(...prices) : 0,
    maxPrice: prices.length ? Math.max(...prices) : 0,
    totalStock,
    inStock: variants.some(v => v.stock > 0),
    searchText,
  }).where(eq(products.id, productId))
}

/** Validates variant option combinations: one value per attribute, same attributes everywhere, no duplicates. */
function validateVariantOptions(input: ProductInput, valueToAttr: Map<number, number>) {
  const fieldError = (index: number, message: string) =>
    new AppError('VALIDATION_ERROR', message, { [`variants.${index}.attributeValueIds`]: message })

  if (input.variants.length === 1) {
    const attrs = input.variants[0]!.attributeValueIds.map(id => valueToAttr.get(id))
    if (new Set(attrs).size !== attrs.length) throw fieldError(0, 'برای هر ویژگی فقط یک مقدار انتخاب کنید.')
    return
  }

  let expected: string | undefined
  const combos = new Set<string>()
  for (const [i, v] of input.variants.entries()) {
    if (!v.attributeValueIds.length) throw fieldError(i, 'برای محصول چندتنوعی، ویژگی هر تنوع (مثلاً رنگ) را مشخص کنید.')
    const attrs = v.attributeValueIds.map(id => valueToAttr.get(id)!)
    if (new Set(attrs).size !== attrs.length) throw fieldError(i, 'برای هر ویژگی فقط یک مقدار انتخاب کنید.')
    const attrKey = [...attrs].sort((a, b) => a - b).join(',')
    expected ??= attrKey
    if (attrKey !== expected) throw fieldError(i, 'همه تنوع‌ها باید ویژگی‌های یکسانی داشته باشند.')
    const combo = [...v.attributeValueIds].sort((a, b) => a - b).join(',')
    if (combos.has(combo)) throw fieldError(i, 'این ترکیب ویژگی تکراری است.')
    combos.add(combo)
  }
}

async function uniqueSlug(tx: Tx, base: string, excludeId: string | null) {
  const root = base || 'product'
  const taken = await tx.select({ slug: products.slug }).from(products)
    .where(and(
      or(eq(products.slug, root), ilike(products.slug, `${root}-%`)),
      excludeId ? sql`${products.id} <> ${excludeId}` : undefined,
    ))
  const set = new Set(taken.map(t => t.slug))
  if (!set.has(root)) return root
  for (let i = 2; ; i++) if (!set.has(`${root}-${i}`)) return `${root}-${i}`
}

/** Creates (id = null) or fully replaces a product with its variants, images, attributes and tags. */
export async function saveProduct(id: string | null, input: ProductInput): Promise<string> {
  const { db } = useAppContext()

  const allValueIds = [...new Set([...input.attributeValueIds, ...input.variants.flatMap(v => v.attributeValueIds)])]
  const valueToAttr = await resolveAttributeValues(allValueIds)
  validateVariantOptions(input, valueToAttr)

  const skus = input.variants.map(v => v.sku).filter(Boolean)
  if (new Set(skus).size !== skus.length) throw new AppError('VALIDATION_ERROR', 'کد SKU تکراری است.')

  if (input.categoryId) {
    const cat = await db.query.categories.findFirst({ where: eq(categories.id, input.categoryId) })
    if (!cat) throw new AppError('VALIDATION_ERROR', undefined, { categoryId: 'دسته‌بندی پیدا نشد.' })
  }

  const mediaIds = [...new Set(input.images.map(i => i.mediaId))]
  if (mediaIds.length) {
    const found = await db.select({ id: media.id }).from(media).where(inArray(media.id, mediaIds))
    if (found.length !== mediaIds.length) throw new AppError('VALIDATION_ERROR', 'برخی تصاویر پیدا نشدند.')
  }

  try {
    return await db.transaction(async (tx) => {
      const existing = id ? await tx.query.products.findFirst({ where: eq(products.id, id) }) : undefined
      if (id && !existing) throw new AppError('NOT_FOUND')

      const slug = input.slug || await uniqueSlug(tx, slugify(input.name), id)
      const fields = {
        name: input.name,
        slug,
        shortDescription: input.shortDescription,
        description: input.description,
        status: input.status,
        categoryId: input.categoryId,
        seoTitle: input.seoTitle,
        seoDescription: input.seoDescription,
        publishedAt: input.status === 'published' ? (existing?.publishedAt ?? new Date()) : existing?.publishedAt ?? null,
      }

      const productId = existing
        ? (await tx.update(products).set(fields).where(eq(products.id, existing.id)).returning({ id: products.id }))[0]!.id
        : (await tx.insert(products).values(fields).returning({ id: products.id }))[0]!.id

      // --- variants: update those with an id, insert new ones, delete the rest ---
      const currentIds = (await tx.select({ id: productVariants.id }).from(productVariants)
        .where(eq(productVariants.productId, productId))).map(r => r.id)
      const incomingIds = input.variants.filter(v => v.id).map(v => v.id!)
      if (incomingIds.some(vid => !currentIds.includes(vid))) throw new AppError('VALIDATION_ERROR', 'تنوع نامعتبر است.')

      await tx.delete(productVariants).where(incomingIds.length
        ? and(eq(productVariants.productId, productId), notInArray(productVariants.id, incomingIds))
        : eq(productVariants.productId, productId))

      for (const [sortOrder, v] of input.variants.entries()) {
        const values = { sku: v.sku, price: v.price, discountPrice: v.discountPrice, stock: v.stock, isActive: v.isActive, sortOrder }
        const variantId = v.id
          ? (await tx.update(productVariants).set(values).where(eq(productVariants.id, v.id)).returning({ id: productVariants.id }))[0]!.id
          : (await tx.insert(productVariants).values({ ...values, productId }).returning({ id: productVariants.id }))[0]!.id
        await tx.delete(variantAttributeValues).where(eq(variantAttributeValues.variantId, variantId))
        if (v.attributeValueIds.length) {
          await tx.insert(variantAttributeValues).values(v.attributeValueIds.map(attributeValueId => ({ variantId, attributeValueId })))
        }
      }

      // --- descriptive attributes ---
      await tx.delete(productAttributeValues).where(eq(productAttributeValues.productId, productId))
      if (input.attributeValueIds.length) {
        await tx.insert(productAttributeValues).values([...new Set(input.attributeValueIds)].map(attributeValueId => ({ productId, attributeValueId })))
      }

      // --- tags (created on demand) ---
      await tx.delete(productTags).where(eq(productTags.productId, productId))
      const tagBySlug = new Map<string, string>(input.tags.map((name): [string, string] => [slugify(name), name]).filter(([s]) => s))
      if (tagBySlug.size) {
        await tx.insert(tags).values([...tagBySlug].map(([slug, name]) => ({ slug, name }))).onConflictDoNothing()
        const tagRows = await tx.select({ id: tags.id }).from(tags).where(inArray(tags.slug, [...tagBySlug.keys()]))
        await tx.insert(productTags).values(tagRows.map(t => ({ productId, tagId: t.id })))
      }

      // --- images, in order (first = primary) ---
      await tx.delete(productImages).where(eq(productImages.productId, productId))
      if (input.images.length) {
        await tx.insert(productImages).values(input.images.map((img, sortOrder) => ({ productId, mediaId: img.mediaId, alt: img.alt, sortOrder })))
      }

      await refreshProductAggregates(tx, productId)
      return productId
    })
  } catch (error) {
    if (isUniqueViolation(error)) {
      const detail = String((error as { cause?: { constraint_name?: string } }).cause?.constraint_name ?? '')
      if (detail.includes('sku')) throw new AppError('CONFLICT', 'این کد SKU برای محصول دیگری ثبت شده است.')
      throw new AppError('CONFLICT', 'این نامک قبلاً استفاده شده است.', { slug: 'این نامک قبلاً استفاده شده است.' })
    }
    throw error
  }
}

export async function getAdminProduct(id: string): Promise<AdminProduct> {
  const { db } = useAppContext()
  const product = await db.query.products.findFirst({ where: eq(products.id, id) })
  if (!product) throw new AppError('NOT_FOUND')

  const [variants, variantValues, productValues, tagRows, images] = await Promise.all([
    db.select().from(productVariants).where(eq(productVariants.productId, id)).orderBy(asc(productVariants.sortOrder)),
    db.select({ variantId: variantAttributeValues.variantId, valueId: variantAttributeValues.attributeValueId })
      .from(variantAttributeValues).innerJoin(productVariants, eq(variantAttributeValues.variantId, productVariants.id))
      .where(eq(productVariants.productId, id)),
    db.select({ valueId: productAttributeValues.attributeValueId }).from(productAttributeValues).where(eq(productAttributeValues.productId, id)),
    db.select({ name: tags.name }).from(productTags).innerJoin(tags, eq(productTags.tagId, tags.id)).where(eq(productTags.productId, id)),
    db.select({ image: productImages, media }).from(productImages).innerJoin(media, eq(productImages.mediaId, media.id))
      .where(eq(productImages.productId, id)).orderBy(asc(productImages.sortOrder)),
  ])

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    shortDescription: product.shortDescription,
    description: product.description,
    status: product.status,
    categoryId: product.categoryId,
    tags: tagRows.map(t => t.name),
    attributeValueIds: productValues.map(v => v.valueId),
    images: images.map(r => ({ media: toMediaAsset(r.media), alt: r.image.alt })),
    variants: variants.map(v => ({
      id: v.id,
      sku: v.sku,
      price: v.price,
      discountPrice: v.discountPrice,
      stock: v.stock,
      isActive: v.isActive,
      attributeValueIds: variantValues.filter(x => x.variantId === v.id).map(x => x.valueId),
    })),
    seoTitle: product.seoTitle,
    seoDescription: product.seoDescription,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  }
}

export async function listAdminProducts(query: AdminProductListQuery) {
  const { db } = useAppContext()
  const conditions = [
    query.status ? eq(products.status, query.status) : undefined,
    query.categoryId ? eq(products.categoryId, query.categoryId) : undefined,
    query.q ? ilike(products.searchText, `%${normalizeForSearch(query.q)}%`) : undefined,
  ]
  const where = and(...conditions)

  const [rows, [total]] = await Promise.all([
    db.select({
      id: products.id, name: products.name, slug: products.slug, status: products.status,
      categoryName: categories.name, price: products.minPrice, totalStock: products.totalStock, updatedAt: products.updatedAt,
      variantCount: sql<number>`(select count(*)::int from ${productVariants} where ${productVariants.productId} = ${products.id})`,
    }).from(products).leftJoin(categories, eq(products.categoryId, categories.id))
      .where(where).orderBy(desc(products.updatedAt))
      .limit(query.perPage).offset((query.page - 1) * query.perPage),
    db.select({ n: count() }).from(products).where(where),
  ])

  const images = await primaryImages(rows.map(r => r.id))
  const data: AdminProductRow[] = rows.map(r => ({ ...r, image: images.get(r.id) ?? null, updatedAt: r.updatedAt.toISOString() }))
  return { data, total: total?.n ?? 0 }
}

/** First gallery image per product. */
export async function primaryImages(productIds: string[]) {
  if (!productIds.length) return new Map<string, ReturnType<typeof toMediaAsset>>()
  const rows = await useAppContext().db.selectDistinctOn([productImages.productId], { productId: productImages.productId, alt: productImages.alt, media })
    .from(productImages).innerJoin(media, eq(productImages.mediaId, media.id))
    .where(inArray(productImages.productId, productIds))
    .orderBy(productImages.productId, asc(productImages.sortOrder))
  return new Map(rows.map(r => [r.productId, toMediaAsset(r.media, r.alt)]))
}

export async function setProductStatus(id: string, status: 'draft' | 'published' | 'archived') {
  const { db } = useAppContext()
  const existing = await db.query.products.findFirst({ where: eq(products.id, id) })
  if (!existing) throw new AppError('NOT_FOUND')
  await db.update(products).set({
    status,
    publishedAt: status === 'published' ? (existing.publishedAt ?? new Date()) : existing.publishedAt,
  }).where(eq(products.id, id))
}

export async function deleteProduct(id: string) {
  const deleted = await useAppContext().db.delete(products).where(eq(products.id, id)).returning({ id: products.id })
  if (!deleted.length) throw new AppError('NOT_FOUND')
}
