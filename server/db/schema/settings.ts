import { jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

/** Key/value store for admin-editable configuration (branding, contact, SEO, shipping…). */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
