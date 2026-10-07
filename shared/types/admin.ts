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

/** Admin-editable integration settings (the `integrations` row of the settings table). */
export interface IntegrationSettings {
  torob: { enabled: boolean }
  digikala: {
    enabled: boolean
    syncPrice: boolean
    syncStock: boolean
    /** Added to this shop's price on Digikala (e.g. to cover commission). 0 = same price. */
    priceMarkupPercent: number
  }
}

/** Outcome of one Digikala sync run (or preview). */
export interface DigikalaSyncResult {
  at: string
  dryRun: boolean
  /** Digikala variants whose price or stock was (or would be) changed. */
  changes: { sku: string, digikalaVariantId: number, title: string, price?: { from: number, to: number }, stock?: { from: number, to: number } }[]
  unchanged: number
  /** SKUs in this shop with no Digikala variant using that supplier code. */
  unmatched: string[]
  /** Active variants without a SKU (cannot be matched). */
  withoutSku: number
  errors: string[]
}

export interface AdminIntegrations {
  torob: {
    enabled: boolean
    publicKeyConfigured: boolean
    /** Address to give Torob in its shop panel. */
    endpointUrl: string
    lastRequestAt: string | null
    lastError: string | null
  }
  digikala: IntegrationSettings['digikala'] & {
    tokenConfigured: boolean
    lastSync: DigikalaSyncResult | null
  }
}

export interface AdminDiscountCode {
  id: number
  code: string
  description: string | null
  type: 'percent' | 'fixed'
  /** percent: 1–100; fixed: Rial. */
  value: number
  maxDiscount: number | null
  minSubtotal: number | null
  startsAt: string | null
  endsAt: string | null
  usageLimit: number | null
  perUserLimit: number | null
  isActive: boolean
  /** Uses by orders that were not failed or cancelled before payment. */
  usedCount: number
  /** Total taken off by those uses (Rial). */
  totalDiscount: number
  createdAt: string
}
