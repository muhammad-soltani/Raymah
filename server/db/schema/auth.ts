import { sql } from 'drizzle-orm'
import { boolean, index, integer, pgEnum, pgTable, primaryKey, serial, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}

export const userStatus = pgEnum('user_status', ['active', 'blocked'])
export const otpPurpose = pgEnum('otp_purpose', ['login', 'reset_password'])

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Normalized Iranian mobile, e.g. 09121234567. The account identity. */
  phone: text('phone').notNull().unique(),
  phoneVerifiedAt: timestamp('phone_verified_at', { withTimezone: true }),
  passwordHash: text('password_hash'),
  firstName: text('first_name'),
  lastName: text('last_name'),
  email: text('email'),
  status: userStatus('status').notNull().default('active'),
  ...timestamps,
})

export const sessions = pgTable('sessions', {
  /** SHA-256 of the cookie token; the raw token is never stored. */
  id: text('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  userAgent: text('user_agent'),
  ip: text('ip'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('sessions_user_idx').on(t.userId)])

export const otpCodes = pgTable('otp_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  phone: text('phone').notNull(),
  purpose: otpPurpose('purpose').notNull(),
  codeHash: text('code_hash').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  attempts: integer('attempts').notNull().default(0),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  ip: text('ip'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [
  index('otp_codes_phone_idx').on(t.phone, t.createdAt),
  index('otp_codes_ip_idx').on(t.ip, t.createdAt),
])

/** Generic rate-limit event log (e.g. failed password logins), pruned periodically. */
export const rateLimitEvents = pgTable('rate_limit_events', {
  id: serial('id').primaryKey(),
  key: text('key').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('rate_limit_events_key_idx').on(t.key, t.createdAt)])

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  /** System roles (user, admin) cannot be deleted. */
  isSystem: boolean('is_system').notNull().default(false),
  ...timestamps,
})

export const permissions = pgTable('permissions', {
  key: text('key').primaryKey(),
  description: text('description').notNull(),
})

export const rolePermissions = pgTable('role_permissions', {
  roleId: integer('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
  permissionKey: text('permission_key').notNull().references(() => permissions.key, { onDelete: 'cascade' }),
}, t => [primaryKey({ columns: [t.roleId, t.permissionKey] })])

export const userRoles = pgTable('user_roles', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  roleId: integer('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
}, t => [primaryKey({ columns: [t.userId, t.roleId] })])

export const addresses = pgTable('addresses', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  recipientName: text('recipient_name').notNull(),
  recipientPhone: text('recipient_phone').notNull(),
  province: text('province').notNull(),
  city: text('city').notNull(),
  postalCode: text('postal_code').notNull(),
  addressLine: text('address_line').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  ...timestamps,
}, t => [
  index('addresses_user_idx').on(t.userId),
  // At most one default address per user.
  uniqueIndex('addresses_one_default_idx').on(t.userId).where(sql`${t.isDefault}`),
])
