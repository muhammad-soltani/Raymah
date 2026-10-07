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
  /** Discount-code reduction on the items (never on shipping). */
  discount: rial('discount').notNull().default(0),
  /** The code as entered, kept even if the code is later deleted. */
  discountCode: text('discount_code'),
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
  check('orders_total_matches', sql`${t.total} = ${t.subtotal} - ${t.discount} + ${t.shipping}`),
  check('orders_discount_range', sql`${t.discount} >= 0 and ${t.discount} <= ${t.subtotal}`),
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

export const discountType = pgEnum('discount_type', ['percent', 'fixed'])

/** Discount codes customers enter at checkout. */
export const discountCodes = pgTable('discount_codes', {
  id: serial('id').primaryKey(),
  /** Stored upper-case; matching is case-insensitive. */
  code: text('code').notNull().unique(),
  description: text('description'),
  type: discountType('type').notNull(),
  /** percent: 1–100; fixed: Rial. */
  value: rial('value').notNull(),
  /** percent only: the most it can take off (Rial). */
  maxDiscount: rial('max_discount'),
  /** Item total (Rial) the cart must reach. */
  minSubtotal: rial('min_subtotal'),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  /** Total uses across all customers (null = unlimited). */
  usageLimit: integer('usage_limit'),
  /** Uses per customer (null = unlimited). */
  perUserLimit: integer('per_user_limit'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, t => [
  check('discount_codes_value_positive', sql`${t.value} > 0`),
  check('discount_codes_percent_range', sql`${t.type} <> 'percent' or ${t.value} <= 100`),
])

/** One use of a code by an order. Released (not deleted) when the order fails or is cancelled unpaid. */
export const discountRedemptions = pgTable('discount_redemptions', {
  id: serial('id').primaryKey(),
  codeId: integer('code_id').notNull().references(() => discountCodes.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id').notNull().unique().references(() => orders.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  amount: rial('amount').notNull(),
  releasedAt: timestamp('released_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [
  index('discount_redemptions_code_idx').on(t.codeId, t.userId),
])
