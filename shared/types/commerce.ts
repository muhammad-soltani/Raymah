import type { MediaAsset } from './catalog'
import type { OrderPaymentStatus, OrderStatus } from '../utils/order-status'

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

export interface OrderPaymentData {
  id: string
  provider: string
  amount: number
  status: 'pending' | 'verifying' | 'paid' | 'failed'
  refId: string | null
  cardPan: string | null
  createdAt: string
  verifiedAt: string | null
}

export interface OrderDetail extends OrderSummary {
  subtotal: number
  shipping: number
  address: OrderAddress
  note: string | null
  trackingCode: string | null
  items: OrderItemData[]
  history: OrderHistoryEntry[]
  payments: OrderPaymentData[]
  /** Pending orders: when the stock reservation (and payment window) ends. */
  reservedUntil: string | null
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
  redirectUrl: string
}
