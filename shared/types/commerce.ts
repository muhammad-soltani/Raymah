import type { MediaAsset } from './catalog'
import type { OrderPaymentStatus, OrderStatus } from '../utils/order-status'
import type { PaymentAttemptStatus, PaymentMethod } from '../utils/payment-methods'

export type CartIssue =
  | 'unavailable' // product/variant deleted, unpublished or deactivated
  | 'out_of_stock'
  | 'quantity_reduced' // more requested than in stock; quantity was lowered
  | 'price_changed' // informational: price differs from when it was added

export interface CartLine {
  variantId: string
  productId: string | null
  productName: string
  productSlug: string | null
  variantLabel: string | null
  image: MediaAsset | null
  unitPrice: number
  compareAtPrice: number | null
  quantity: number
  /** Most the customer can buy now (stock and per-item cap). */
  maxQuantity: number
  lineTotal: number
  issues: CartIssue[]
}

export interface CartView {
  lines: CartLine[]
  itemCount: number
  subtotal: number
  shipping: number
  total: number
  /** True when some line blocks checkout (unavailable / out of stock). */
  blocked: boolean
}

export interface OrderAddress {
  recipientName: string
  recipientPhone: string
  province: string
  city: string
  postalCode: string
  addressLine: string
}

export interface OrderItemData {
  id: number
  productId: string | null
  productName: string
  productSlug: string | null
  variantLabel: string | null
  sku: string | null
  imageUrl: string | null
  unitPrice: number
  originalUnitPrice: number
  quantity: number
  lineTotal: number
}

export interface OrderSummary {
  id: string
  number: number
  status: OrderStatus
  paymentStatus: OrderPaymentStatus
  paymentMethod: PaymentMethod | null
  /** Card-to-card details submitted and waiting for an admin. */
  awaitingReview: boolean
  total: number
  itemCount: number
  createdAt: string
  firstImageUrl: string | null
}

export interface OrderHistoryEntry {
  status: OrderStatus
  note: string | null
  createdAt: string
}

/** Card-to-card transfer details entered by the customer. */
export interface CardReceipt {
  /** Bank tracking / reference number of the transfer. */
  referenceNumber: string
  /** Last four digits of the card the customer paid from. */
  cardLast4: string
  /** When the transfer was made, as the customer wrote it (Jalali date and time). */
  paidAt: string
  note: string | null
  submittedAt: string
}

export interface OrderPaymentData {
  id: string
  provider: string
  amount: number
  status: PaymentAttemptStatus
  refId: string | null
  cardPan: string | null
  receipt: CardReceipt | null
  /** Reason given by the admin when a card-to-card payment was rejected. */
  reviewNote: string | null
  createdAt: string
  verifiedAt: string | null
}

/** Where to transfer for card-to-card, shown on the order page. */
export interface CardToCardInfo {
  cardNumber: string
  holderName: string
  bankName: string
  sheba: string
  instructions: string
}

export interface OrderDetail extends OrderSummary {
  subtotal: number
  /** Taken off the items by a discount code (Rial). */
  discount: number
  discountCode: string | null
  shipping: number
  address: OrderAddress
  note: string | null
  trackingCode: string | null
  items: OrderItemData[]
  history: OrderHistoryEntry[]
  payments: OrderPaymentData[]
  /** Pending orders: when the stock reservation (and payment window) ends. */
  reservedUntil: string | null
  /** Pending card-to-card orders: the account to transfer to. */
  cardToCard: CardToCardInfo | null
}

export interface AdminOrderRow extends OrderSummary {
  customerName: string
  customerPhone: string
}

export interface AdminOrderDetail extends OrderDetail {
  customerName: string
  customerPhone: string
  userId: string | null
  allowedTransitions: OrderStatus[]
}

export interface CheckoutResult {
  orderId: string
  number: number
  /** Gateway page (absolute URL) or, for card-to-card, the order page on this site (path). */
  redirectUrl: string
}

/** A payment method as offered at checkout. */
export interface CheckoutPaymentMethod {
  method: PaymentMethod
  label: string
  description: string
  /** False when the method is on but cannot take this order (e.g. outside SnappPay's credit limit). */
  available: boolean
  /** Why it is unavailable, or the gateway's own offer text. */
  note: string | null
}

/** A discount code checked against the customer's current cart (checkout preview). */
export interface DiscountQuote {
  code: string
  /** e.g. «۲۰٪ (حداکثر ۵۰۰٬۰۰۰ تومان)». */
  label: string
  subtotal: number
  discount: number
  /** Recomputed on the discounted item total (free-shipping threshold). */
  shipping: number
  total: number
}
