import { sql } from 'drizzle-orm'
import { bigint, boolean, check, index, integer, jsonb, pgEnum, pgTable, serial, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { ORDER_STATUSES, PAYMENT_STATUSES } from '../../../shared/utils/order-status'
import { PAYMENT_ATTEMPT_STATUSES } from '../../../shared/utils/payment-methods'
import type { CardReceipt, OrderAddress } from '../../../shared/types/commerce'
import { users } from './auth'
import { products, productVariants } from './catalog'

const rial = (name: string) => bigint(name, { mode: 'number' })

export const orderStatus = pgEnum('order_status', ORDER_STATUSES)
export const orderPaymentStatus = pgEnum('order_payment_status', PAYMENT_STATUSES)
export const paymentStatus = pgEnum('payment_status', PAYMENT_ATTEMPT_STATUSES)

/** One server-side cart per signed-in user. */
export const carts = pgTable('carts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
})

export const cartItems = pgTable('cart_items', {
  id: serial('id').primaryKey(),
  cartId: uuid('cart_id').notNull().references(() => carts.id, { onDelete: 'cascade' }),
  variantId: uuid('variant_id').notNull().references(() => productVariants.id, { onDelete: 'cascade' }),
  quantity: integer('quantity').notNull(),
  /** Price last shown to the customer, to tell them when it changes. */
  seenUnitPrice: rial('seen_unit_price').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [
  unique('cart_items_variant_uq').on(t.cartId, t.variantId),
  check('cart_items_quantity_positive', sql`${t.quantity} > 0`),
])

export const orders = pgTable('orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Human-friendly order number shown to customers. */
  number: integer('number').notNull().unique().generatedAlwaysAsIdentity({ startWith: 100_001 }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  status: orderStatus('status').notNull().default('pending'),
  paymentStatus: orderPaymentStatus('payment_status').notNull().default('unpaid'),
  /** Method chosen at checkout (zarinpal, snapppay, digipay, card_to_card…). */
  paymentMethod: text('payment_method'),
  subtotal: rial('subtotal').notNull(),
  shipping: rial('shipping').notNull(),
  total: rial('total').notNull(),
  // Snapshots: the order must not change when the profile or address book changes.
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  address: jsonb('address').$type<OrderAddress>().notNull(),
  note: text('note'),
  trackingCode: text('tracking_code'),
  /** Unpaid orders release their stock after this time. */
  reservedUntil: timestamp('reserved_until', { withTimezone: true }),
  /** Set once reserved stock has been returned, so it is never returned twice. */
  stockReleased: boolean('stock_released').notNull().default(false),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, t => [
  index('orders_user_idx').on(t.userId, t.createdAt),
  index('orders_status_idx').on(t.status, t.createdAt),
  index('orders_pending_expiry_idx').on(t.reservedUntil).where(sql`${t.status} = 'pending'`),
  check('orders_total_matches', sql`${t.total} = ${t.subtotal} + ${t.shipping}`),
])

/** Line items with name and price snapshots taken at purchase time. */
export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
  variantId: uuid('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
  productName: text('product_name').notNull(),
  productSlug: text('product_slug'),
  variantLabel: text('variant_label'),
  sku: text('sku'),
  imageUrl: text('image_url'),
  unitPrice: rial('unit_price').notNull(),
  originalUnitPrice: rial('original_unit_price').notNull(),
  quantity: integer('quantity').notNull(),
  lineTotal: rial('line_total').notNull(),
}, t => [
  index('order_items_order_idx').on(t.orderId),
  index('order_items_product_idx').on(t.productId),
  check('order_items_quantity_positive', sql`${t.quantity} > 0`),
])

export const orderStatusHistory = pgTable('order_status_history', {
  id: serial('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  fromStatus: orderStatus('from_status'),
  toStatus: orderStatus('to_status').notNull(),
  note: text('note'),
  changedBy: uuid('changed_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [index('order_status_history_order_idx').on(t.orderId, t.createdAt)])

export const payments = pgTable('payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  amount: rial('amount').notNull(),
  status: paymentStatus('status').notNull().default('pending'),
  /** Gateway's payment id (Zarinpal "authority"). */
  authority: text('authority').unique(),
  refId: text('ref_id'),
  cardPan: text('card_pan'),
  failureReason: text('failure_reason'),
  raw: jsonb('raw'),
  /** Gateway-specific values kept between steps (e.g. SnappPay token, DigiPay ticket type). */
  meta: jsonb('meta').$type<Record<string, unknown>>(),
  /** Card-to-card: transfer details submitted by the customer. */
  receipt: jsonb('receipt').$type<CardReceipt>(),
  /** Card-to-card: the admin's reason when rejecting, shown to the customer. */
  reviewNote: text('review_note'),
  reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
}, t => [index('payments_order_idx').on(t.orderId)])
