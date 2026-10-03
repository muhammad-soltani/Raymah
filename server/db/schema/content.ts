import { sql } from 'drizzle-orm'
import { boolean, check, index, integer, pgEnum, pgTable, primaryKey, serial, smallint, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { users } from './auth'
import { products, tags } from './catalog'
import { media } from './media'

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

export const reviewStatus = pgEnum('review_status', ['pending', 'approved', 'rejected'])

/** One review per user per product; visible only after admin approval. */
export const reviews = pgTable('reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  /** Display name snapshot (e.g. "سارا ا."), so reviews survive account deletion. */
  authorName: text('author_name').notNull(),
  rating: smallint('rating').notNull(),
  text: text('text').notNull(),
  status: reviewStatus('status').notNull().default('pending'),
  /** The author had a paid order containing this product when reviewing. */
  isVerifiedPurchase: boolean('is_verified_purchase').notNull().default(false),
  moderatedBy: uuid('moderated_by').references(() => users.id, { onDelete: 'set null' }),
  moderatedAt: timestamp('moderated_at', { withTimezone: true }),
  ...timestamps,
}, t => [
  unique('reviews_product_user_uq').on(t.productId, t.userId),
  index('reviews_product_status_idx').on(t.productId, t.status, t.createdAt),
  index('reviews_status_idx').on(t.status, t.createdAt),
  check('reviews_rating_range', sql`${t.rating} between 1 and 5`),
])

// ---------------------------------------------------------------------------
// Blog
// ---------------------------------------------------------------------------

export const postStatus = pgEnum('post_status', ['draft', 'published'])

export const blogCategories = pgTable('blog_categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0),
})

export const blogPosts = pgTable('blog_posts', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  slug: text('slug').notNull().unique(),
  excerpt: text('excerpt'),
  /** Markdown source as written in admin. */
  content: text('content').notNull().default(''),
  /** Sanitized HTML rendered from `content` at save time. */
  contentHtml: text('content_html').notNull().default(''),
  coverImageId: uuid('cover_image_id').references(() => media.id, { onDelete: 'set null' }),
  categoryId: integer('category_id').references(() => blogCategories.id, { onDelete: 'set null' }),
  authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
  status: postStatus('status').notNull().default('draft'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  readingMinutes: smallint('reading_minutes').notNull().default(1),
  seoTitle: text('seo_title'),
  seoDescription: text('seo_description'),
  ...timestamps,
}, t => [
  index('blog_posts_listing_idx').on(t.status, t.publishedAt),
  index('blog_posts_category_idx').on(t.categoryId),
])

export const blogPostTags = pgTable('blog_post_tags', {
  postId: uuid('post_id').notNull().references(() => blogPosts.id, { onDelete: 'cascade' }),
  tagId: integer('tag_id').notNull().references(() => tags.id, { onDelete: 'cascade' }),
}, t => [primaryKey({ columns: [t.postId, t.tagId] }), index('blog_post_tags_tag_idx').on(t.tagId)])

// ---------------------------------------------------------------------------
// Static pages (About, terms, …)
// ---------------------------------------------------------------------------

export const pages = pgTable('pages', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  content: text('content').notNull().default(''),
  contentHtml: text('content_html').notNull().default(''),
  isPublished: boolean('is_published').notNull().default(true),
  seoTitle: text('seo_title'),
  seoDescription: text('seo_description'),
  ...timestamps,
})

// ---------------------------------------------------------------------------
// Contact form
// ---------------------------------------------------------------------------

export const contactStatus = pgEnum('contact_status', ['new', 'read', 'archived'])

export const contactMessages = pgTable('contact_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  phone: text('phone'),
  email: text('email'),
  subject: text('subject'),
  message: text('message').notNull(),
  status: contactStatus('status').notNull().default('new'),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  ip: text('ip'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [
  index('contact_messages_status_idx').on(t.status, t.createdAt),
  index('contact_messages_ip_idx').on(t.ip, t.createdAt),
])
