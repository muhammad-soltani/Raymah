export const ORDER_STATUSES = ['pending', 'paid', 'processing', 'preparing', 'shipped', 'completed', 'cancelled', 'failed'] as const
export type OrderStatus = typeof ORDER_STATUSES[number]

export const PAYMENT_STATUSES = ['unpaid', 'paid', 'refund_required'] as const
export type OrderPaymentStatus = typeof PAYMENT_STATUSES[number]

/**
 * Allowed order transitions. Anything not listed is rejected, e.g. a shipped order
 * cannot go back to processing, and a cancelled order is final.
 *
 * pending → paid       payment verified (system)
 * pending → failed     payment failed / cancelled / reservation expired (system)
 */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['paid', 'failed', 'cancelled'],
  paid: ['processing', 'cancelled'],
  processing: ['preparing', 'cancelled'],
  preparing: ['shipped', 'cancelled'],
  shipped: ['completed'],
  completed: [],
  cancelled: [],
  failed: [],
}

/** Transitions an admin may trigger by hand (payment-driven ones are system-only). */
const MANUAL: Record<OrderStatus, readonly OrderStatus[]> = {
  ...TRANSITIONS,
  pending: ['cancelled'],
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to)
}

export function manualTransitions(from: OrderStatus): readonly OrderStatus[] {
  return MANUAL[from]
}

/** Orders in these states hold reserved stock. */
export const STOCK_HOLDING_STATUSES: readonly OrderStatus[] = ['pending', 'paid', 'processing', 'preparing', 'shipped', 'completed']

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'در انتظار پرداخت',
  paid: 'پرداخت شده',
  processing: 'در حال پردازش',
  preparing: 'در حال آماده‌سازی',
  shipped: 'ارسال شده',
  completed: 'تحویل شده',
  cancelled: 'لغو شده',
  failed: 'ناموفق',
}

export const ORDER_STATUS_TONES: Record<OrderStatus, 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info'> = {
  pending: 'warning',
  paid: 'info',
  processing: 'info',
  preparing: 'primary',
  shipped: 'primary',
  completed: 'success',
  cancelled: 'neutral',
  failed: 'danger',
}

/** Customer-facing progress steps (cancelled/failed are shown separately). */
export const ORDER_PROGRESS: readonly OrderStatus[] = ['paid', 'processing', 'preparing', 'shipped', 'completed']
