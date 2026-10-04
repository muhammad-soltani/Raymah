import type { OrderStatus } from '../utils/order-status'
import type { PaymentMethod } from '../utils/payment-methods'
import type { Permission } from '../utils/permissions'
import type { OrderSummary } from './commerce'

export interface DailyPoint {
  /** Tehran calendar day, ISO (YYYY-MM-DD). */
  date: string
  revenue: number
  orders: number
}

export interface BestSeller {
  productId: string | null
  name: string
  slug: string | null
  quantity: number
  revenue: number
}

export interface SalesReport {
  range: { from: string, to: string }
  summary: {
    revenue: number
    paidOrders: number
    averageOrderValue: number
    itemsSold: number
    ordersCreated: number
    completed: number
    cancelled: number
    failed: number
    newUsers: number
  }
  daily: DailyPoint[]
  bestSellers: BestSeller[]
  statusBreakdown: { status: OrderStatus, count: number }[]
}

export interface LowStockItem {
  variantId: string
  productId: string
  productName: string
  variantLabel: string | null
  stock: number
}

export interface DashboardData {
  totals: { users: number, products: number, orders: number | null, revenue: number | null }
  today: { revenue: number, orders: number } | null
  last30: DailyPoint[] | null
  statusCounts: { status: OrderStatus, count: number }[] | null
  recentOrders: (OrderSummary & { customerName: string })[] | null
  recentUsers: { id: string, name: string, phone: string, createdAt: string }[] | null
  lowStock: LowStockItem[] | null
  pendingReviews: number | null
  newMessages: number | null
}

export interface AdminUserRow {
  id: string
  phone: string
  name: string
  email: string | null
  status: 'active' | 'blocked'
  roles: { id: number, key: string, name: string }[]
  orderCount: number
  createdAt: string
}

export interface AdminUserDetail extends AdminUserRow {
  phoneVerifiedAt: string | null
  hasPassword: boolean
  totalSpent: number
  activeSessions: number
  recentOrders: OrderSummary[]
  addressCount: number
}

export interface AdminRole {
  id: number
  key: string
  name: string
  isSystem: boolean
  permissions: Permission[]
  userCount: number
}

/** Stored payment settings (the `payments` row of the settings table). */
export interface PaymentSettings {
  enabled: Partial<Record<PaymentMethod, boolean>>
  cardToCard: {
    cardNumber: string
    holderName: string
    bankName: string
    sheba: string
    instructions: string
    reserveHours: number
  }
}

/** One row of the admin Payment methods page. */
export interface AdminPaymentMethod {
  method: PaymentMethod
  label: string
  description: string
  enabled: boolean
  /** Credentials present (gateways) or card details filled in (card-to-card). */
  configured: boolean
  /** What is missing when not configured, e.g. the .env variables to set. */
  setupHint: string | null
}

export interface AdminPaymentSettings {
  methods: AdminPaymentMethod[]
  cardToCard: PaymentSettings['cardToCard']
}
