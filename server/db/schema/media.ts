import { index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { users } from './auth'

export interface StoredSize {
  key: string
  width: number
  height: number
}

/** An uploaded image. Only re-encoded WebP sizes are stored; the original file is discarded. */
export const media = pgTable('media', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Display only — never used to build file paths. */
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  bytes: integer('bytes').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  sizes: jsonb('sizes').$type<Record<'thumb' | 'card' | 'large', StoredSize>>().notNull(),
  alt: text('alt'),
  uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('media_created_idx').on(t.createdAt)])
