import { sql } from 'drizzle-orm'
import { bigint, boolean, check, doublePrecision, foreignKey, index, integer, pgEnum, pgTable, primaryKey, serial, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { media } from './media'

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}

/** Rial amounts. bigint keeps order totals safe; mode 'number' is exact below 2^53. */
const rial = (name: string) => bigint(name, { mode: 'number' })

export const productStatus = pgEnum('product_status', ['draft', 'published', 'archived'])

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  parentId: integer('parent_id'),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
  imageId: uuid('image_id').references(() => media.id, { onDelete: 'set null' }),
  sortOrder: integer('sort_order').notNull().default(0),
  isPublished: boolean('is_published').notNull().default(true),
  seoTitle: text('seo_title'),
  seoDescription: text('seo_description'),
  ...timestamps,
}, t => [
  foreignKey({ columns: [t.parentId], foreignColumns: [t.id] }).onDelete('restrict'),
  index('categories_parent_idx').on(t.parentId, t.sortOrder),
])

export const products = pgTable('products', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  shortDescription: text('short_description'),
  description: text('description'),
  status: productStatus('status').notNull().default('draft'),
  categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
  seoTitle: text('seo_title'),
  seoDescription: text('seo_description'),
  // Denormalized from variants/tags for fast listing, filtering and search.
  // Maintained by refreshProductAggregates() whenever variants or stock change.
  minPrice: rial('min_price').notNull().default(0),
  maxPrice: rial('max_price').notNull().default(0),
  totalStock: integer('total_stock').notNull().default(0),
  inStock: boolean('in_stock').notNull().default(false),
  searchText: text('search_text').notNull().default(''),
  /** From approved reviews; maintained by refreshProductRating(). */
  ratingAverage: doublePrecision('rating_average').notNull().default(0),
  ratingCount: integer('rating_count').notNull().default(0),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  ...timestamps,
}, t => [
  index('products_listing_idx').on(t.status, t.publishedAt),
  index('products_category_idx').on(t.categoryId),
  index('products_price_idx').on(t.minPrice),
  index('products_search_trgm_idx').using('gin', sql`${t.searchText} gin_trgm_ops`),
])

export const productVariants = pgTable('product_variants', {
  id: uuid('id').primaryKey().defaultRandom(),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  sku: text('sku').unique(),
  price: rial('price').notNull(),
  discountPrice: rial('discount_price'),
  stock: integer('stock').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  ...timestamps,
}, t => [
  index('product_variants_product_idx').on(t.productId),
  check('product_variants_stock_non_negative', sql`${t.stock} >= 0`),
  check('product_variants_price_positive', sql`${t.price} > 0`),
  check('product_variants_discount_lt_price', sql`${t.discountPrice} is null or ${t.discountPrice} < ${t.price}`),
])

export const attributes = pgTable('attributes', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  isFilterable: boolean('is_filterable').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
})

export const attributeValues = pgTable('attribute_values', {
  id: serial('id').primaryKey(),
  attributeId: integer('attribute_id').notNull().references(() => attributes.id, { onDelete: 'cascade' }),
  value: text('value').notNull(),
  slug: text('slug').notNull(),
  colorHex: text('color_hex'),
  sortOrder: integer('sort_order').notNull().default(0),
}, t => [unique('attribute_values_slug_uq').on(t.attributeId, t.slug)])

/** Values that define a variant (e.g. color=red, size=M). */
export const variantAttributeValues = pgTable('variant_attribute_values', {
  variantId: uuid('variant_id').notNull().references(() => productVariants.id, { onDelete: 'cascade' }),
  attributeValueId: integer('attribute_value_id').notNull().references(() => attributeValues.id, { onDelete: 'restrict' }),
}, t => [
  primaryKey({ columns: [t.variantId, t.attributeValueId] }),
  index('variant_attribute_values_value_idx').on(t.attributeValueId),
])

/** Descriptive values on the product itself (e.g. material=linen). */
export const productAttributeValues = pgTable('product_attribute_values', {
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  attributeValueId: integer('attribute_value_id').notNull().references(() => attributeValues.id, { onDelete: 'restrict' }),
}, t => [
  primaryKey({ columns: [t.productId, t.attributeValueId] }),
  index('product_attribute_values_value_idx').on(t.attributeValueId),
])

export const tags = pgTable('tags', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
})

export const productTags = pgTable('product_tags', {
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  tagId: integer('tag_id').notNull().references(() => tags.id, { onDelete: 'cascade' }),
}, t => [
  primaryKey({ columns: [t.productId, t.tagId] }),
  index('product_tags_tag_idx').on(t.tagId),
])

/** Ordered gallery; the first image (lowest sort_order) is the primary image. */
export const productImages = pgTable('product_images', {
  id: serial('id').primaryKey(),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  mediaId: uuid('media_id').notNull().references(() => media.id, { onDelete: 'restrict' }),
  alt: text('alt'),
  sortOrder: integer('sort_order').notNull().default(0),
}, t => [index('product_images_product_idx').on(t.productId, t.sortOrder)])
