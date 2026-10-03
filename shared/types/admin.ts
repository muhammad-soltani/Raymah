import type { OrderStatus } from '../utils/order-status'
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
