import { and, asc, count, desc, eq, exists, gte, ilike, inArray, lte, sql, type SQL } from 'drizzle-orm'
import type { ProductListQuery } from '#shared/schemas/catalog'
import type { FilterFacets, ProductCardData, ProductDetail, ProductOption } from '#shared/types/catalog'
import { normalizeForSearch } from '#shared/utils/text'
import {
  attributes, attributeValues, categories, media, productAttributeValues, productImages, products,
  productTags, productVariants, tags, variantAttributeValues,
} from '../db/schema'
import { useAppContext } from '../utils/context'
import { getCategoryPage, getDescendantIds } from './category'
import { toMediaAsset } from './media'
import { primaryImages } from './product'

const effectivePrice = (v: { price: number, discountPrice: number | null }) => v.discountPrice ?? v.price

/** Cheapest active variant per product → price, compare-at price, variant count. */
async function priceInfo(productIds: string[]) {
  const map = new Map<string, { price: number, compareAtPrice: number | null, variantCount: number }>()
  if (!productIds.length) return map
  const variants = await useAppContext().db.select({
    productId: productVariants.productId, price: productVariants.price, discountPrice: productVariants.discountPrice,
  }).from(productVariants)
    .where(and(inArray(productVariants.productId, productIds), eq(productVariants.isActive, true)))

  for (const v of variants) {
    const current = map.get(v.productId)
    const eff = effectivePrice(v)
    const entry = { price: eff, compareAtPrice: v.discountPrice !== null ? v.price : null, variantCount: (current?.variantCount ?? 0) + 1 }
    if (!current || eff < current.price) map.set(v.productId, entry)
    else current.variantCount++
  }
  return map
}

async function toCards(rows: { id: string, name: string, slug: string, shortDescription: string | null, inStock: boolean }[]): Promise<ProductCardData[]> {
  const ids = rows.map(r => r.id)
  const [images, prices] = await Promise.all([primaryImages(ids), priceInfo(ids)])
  return rows.map((r) => {
    const p = prices.get(r.id)
    return {
      id: r.id,
      name: r.name,
      slug: r.slug,
      shortDescription: r.shortDescription,
      price: p?.price ?? 0,
      compareAtPrice: p?.compareAtPrice ?? null,
      inStock: r.inStock,
      hasVariants: (p?.variantCount ?? 0) > 1,
      image: images.get(r.id) ?? null,
    }
  })
}

/** Product is visible only when published and its category (if any) is visible. */
async function visibleCategoryCondition(): Promise<SQL | undefined> {
  const hidden = await useAppContext().db.select({ id: categories.id, parentId: categories.parentId, isPublished: categories.isPublished }).from(categories)
  const byId = new Map(hidden.map(c => [c.id, c]))
  const hiddenIds = hidden.filter((c) => {
    for (let cur: typeof c | undefined = c; cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) {
      if (!cur.isPublished) return true
    }
    return false
  }).map(c => c.id)
  return hiddenIds.length ? sql`(${products.categoryId} is null or ${products.categoryId} not in (${sql.join(hiddenIds.map(id => sql`${id}`), sql`, `)}))` : undefined
}

/** Product has (in an active variant or as a descriptive value) any of the given attribute values. */
function hasAnyValue(valueIds: number[]) {
  const db = useAppContext().db
  return sql`(${exists(db.select({ x: sql`1` }).from(variantAttributeValues)
    .innerJoin(productVariants, eq(variantAttributeValues.variantId, productVariants.id))
    .where(and(
      eq(productVariants.productId, products.id),
      eq(productVariants.isActive, true),
      inArray(variantAttributeValues.attributeValueId, valueIds),
    )))} or ${exists(db.select({ x: sql`1` }).from(productAttributeValues)
    .where(and(eq(productAttributeValues.productId, products.id), inArray(productAttributeValues.attributeValueId, valueIds))))})`
}

export type ListResult = { data: ProductCardData[], total: number, notFound?: boolean }

export async function listProducts(query: ProductListQuery): Promise<ListResult> {
  const { db } = useAppContext()
  const conditions: (SQL | undefined)[] = [eq(products.status, 'published'), await visibleCategoryCondition()]

  if (query.category) {
    const category = await getCategoryPage(query.category)
    if (!category) return { data: [], total: 0, notFound: true }
    conditions.push(inArray(products.categoryId, await getDescendantIds(category.id)))
  }

  if (query.q) {
    // Every word must appear (trigram index makes ILIKE fast).
    for (const word of normalizeForSearch(query.q).split(' ').filter(Boolean).slice(0, 6)) {
      conditions.push(ilike(products.searchText, `%${word.replace(/[%_\\]/g, '\\$&')}%`))
    }
  }

  if (query.tag) {
    conditions.push(exists(db.select({ x: sql`1` }).from(productTags).innerJoin(tags, eq(productTags.tagId, tags.id))
      .where(and(eq(productTags.productId, products.id), eq(tags.slug, query.tag)))))
  }

  if (query.v.length) {
    // OR within the same attribute (red or blue), AND across attributes (red and size M).
    const rows = await db.select({ id: attributeValues.id, attributeId: attributeValues.attributeId })
      .from(attributeValues).where(inArray(attributeValues.id, query.v))
    const groups = new Map<number, number[]>()
    for (const r of rows) groups.set(r.attributeId, [...(groups.get(r.attributeId) ?? []), r.id])
    for (const ids of groups.values()) conditions.push(hasAnyValue(ids))
  }

  if (query.minPrice !== undefined) conditions.push(gte(products.maxPrice, query.minPrice))
  if (query.maxPrice !== undefined) conditions.push(lte(products.minPrice, query.maxPrice))
  if (query.inStock) conditions.push(eq(products.inStock, true))

  const where = and(...conditions)
  const order = {
    newest: [desc(products.publishedAt), desc(products.id)],
    price_asc: [asc(products.minPrice), desc(products.publishedAt)],
    price_desc: [desc(products.minPrice), desc(products.publishedAt)],
    in_stock: [desc(products.inStock), desc(products.publishedAt)],
  }[query.sort]

  const [rows, [total]] = await Promise.all([
    db.select({ id: products.id, name: products.name, slug: products.slug, shortDescription: products.shortDescription, inStock: products.inStock })
      .from(products).where(where).orderBy(...order)
      .limit(query.perPage).offset((query.page - 1) * query.perPage),
    db.select({ n: count() }).from(products).where(where),
  ])

  return { data: await toCards(rows), total: total?.n ?? 0 }
}

export async function getProductDetail(slug: string): Promise<ProductDetail | null> {
  const { db } = useAppContext()
  const visibleCategory = await visibleCategoryCondition()
  const [product] = await db.select().from(products)
    .where(and(eq(products.slug, slug), eq(products.status, 'published'), visibleCategory))
  if (!product) return null

  const [variants, variantValues, specRows, tagRows, images, category] = await Promise.all([
    db.select().from(productVariants)
      .where(and(eq(productVariants.productId, product.id), eq(productVariants.isActive, true)))
      .orderBy(asc(productVariants.sortOrder)),
    db.select({ variantId: variantAttributeValues.variantId, value: attributeValues, attribute: attributes })
      .from(variantAttributeValues)
      .innerJoin(productVariants, eq(variantAttributeValues.variantId, productVariants.id))
      .innerJoin(attributeValues, eq(variantAttributeValues.attributeValueId, attributeValues.id))
      .innerJoin(attributes, eq(attributeValues.attributeId, attributes.id))
      .where(and(eq(productVariants.productId, product.id), eq(productVariants.isActive, true)))
      .orderBy(asc(attributes.sortOrder), asc(attributeValues.sortOrder)),
    db.select({ attribute: attributes.name, value: attributeValues.value }).from(productAttributeValues)
      .innerJoin(attributeValues, eq(productAttributeValues.attributeValueId, attributeValues.id))
      .innerJoin(attributes, eq(attributeValues.attributeId, attributes.id))
      .where(eq(productAttributeValues.productId, product.id))
      .orderBy(asc(attributes.sortOrder), asc(attributeValues.sortOrder)),
    db.select({ name: tags.name, slug: tags.slug }).from(productTags).innerJoin(tags, eq(productTags.tagId, tags.id))
      .where(eq(productTags.productId, product.id)),
    db.select({ alt: productImages.alt, media }).from(productImages).innerJoin(media, eq(productImages.mediaId, media.id))
      .where(eq(productImages.productId, product.id)).orderBy(asc(productImages.sortOrder)),
    product.categoryId
      ? db.select({ slug: categories.slug }).from(categories).where(eq(categories.id, product.categoryId)).then(r => r[0])
      : undefined,
  ])
  const categoryPage = category ? await getCategoryPage(category.slug) : null

  // Variant pickers: each attribute used by variants, with only the values actually in use.
  const options = new Map<number, ProductOption>()
  for (const row of variantValues) {
    const opt = options.get(row.attribute.id) ?? { attributeId: row.attribute.id, name: row.attribute.name, slug: row.attribute.slug, values: [] }
    if (!opt.values.some(v => v.id === row.value.id)) {
      opt.values.push({ id: row.value.id, value: row.value.value, slug: row.value.slug, colorHex: row.value.colorHex })
    }
    options.set(row.attribute.id, opt)
  }

  const specs = new Map<string, string[]>()
  for (const row of specRows) specs.set(row.attribute, [...(specs.get(row.attribute) ?? []), row.value])

  const cheapest = [...variants].sort((a, b) => effectivePrice(a) - effectivePrice(b))[0]

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    shortDescription: product.shortDescription,
    description: product.description,
    seoTitle: product.seoTitle,
    seoDescription: product.seoDescription,
    category: categoryPage ? { name: categoryPage.name, slug: categoryPage.slug } : null,
    breadcrumbs: categoryPage?.breadcrumbs ?? [],
    images: images.map(r => toMediaAsset(r.media, r.alt ?? product.name)),
    variants: variants.map(v => ({
      id: v.id,
      sku: v.sku,
      price: v.price,
      discountPrice: v.discountPrice,
      stock: v.stock,
      attributeValueIds: variantValues.filter(x => x.variantId === v.id).map(x => x.value.id),
    })),
    options: [...options.values()],
    specs: [...specs].map(([name, values]) => ({ name, values })),
    tags: tagRows,
    price: cheapest ? effectivePrice(cheapest) : 0,
    compareAtPrice: cheapest?.discountPrice != null ? cheapest.price : null,
    inStock: product.inStock,
    rating: { average: product.ratingAverage, count: product.ratingCount },
    updatedAt: product.updatedAt.toISOString(),
  }
}

/** Filter options (with product counts) and price range for visible products, optionally in a category. */
export async function getFilterFacets(categorySlug?: string): Promise<FilterFacets> {
  const { db } = useAppContext()
  const conditions: (SQL | undefined)[] = [eq(products.status, 'published'), await visibleCategoryCondition()]
  if (categorySlug) {
    const category = await getCategoryPage(categorySlug)
    if (!category) return { attributes: [], price: null }
    conditions.push(inArray(products.categoryId, await getDescendantIds(category.id)))
  }
  const where = and(...conditions)

  const [priceRow] = await db.select({
    min: sql<number | null>`min(${products.minPrice})::bigint`,
    max: sql<number | null>`max(${products.maxPrice})::bigint`,
  }).from(products).where(where)

  // (product, value) pairs from active variants and descriptive attributes.
  const pairs = sql`(
    select ${productVariants.productId} as product_id, ${variantAttributeValues.attributeValueId} as value_id
      from ${variantAttributeValues}
      join ${productVariants} on ${productVariants.id} = ${variantAttributeValues.variantId} and ${productVariants.isActive}
    union
    select ${productAttributeValues.productId}, ${productAttributeValues.attributeValueId} from ${productAttributeValues}
  )`
  const visible = db.select({ id: products.id }).from(products).where(where)
  const counts = await db.execute<{ value_id: number, n: number }>(sql`
    select p.value_id, count(distinct p.product_id)::int as n
    from ${pairs} p
    where p.product_id in (${visible})
    group by p.value_id`)
  const countByValue = new Map([...counts].map(r => [Number(r.value_id), Number(r.n)]))

  const valueRows = countByValue.size
    ? await db.select({ value: attributeValues, attribute: attributes }).from(attributeValues)
        .innerJoin(attributes, eq(attributeValues.attributeId, attributes.id))
        .where(and(inArray(attributeValues.id, [...countByValue.keys()]), eq(attributes.isFilterable, true)))
        .orderBy(asc(attributes.sortOrder), asc(attributes.id), asc(attributeValues.sortOrder))
    : []

  const grouped = new Map<number, FilterFacets['attributes'][number]>()
  for (const { value, attribute } of valueRows) {
    const g = grouped.get(attribute.id) ?? { attributeId: attribute.id, name: attribute.name, slug: attribute.slug, values: [] }
    g.values.push({ id: value.id, value: value.value, slug: value.slug, colorHex: value.colorHex, count: countByValue.get(value.id)! })
    grouped.set(attribute.id, g)
  }

  return {
    attributes: [...grouped.values()],
    price: priceRow?.min != null && priceRow.max != null ? { min: Number(priceRow.min), max: Number(priceRow.max) } : null,
  }
}
