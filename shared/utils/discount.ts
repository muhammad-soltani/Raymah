import { toEnglishDigits } from './phone'

export type DiscountType = 'percent' | 'fixed'

export const DISCOUNT_CODE_PATTERN = /^[A-Z0-9_-]{3,30}$/

/** "  rayMah-۱۰ " → "RAYMAH-10": codes are matched case-insensitively, Persian digits allowed. */
export function normalizeDiscountCode(input: string): string {
  return toEnglishDigits(input).trim().toUpperCase()
}

/**
 * Amount a code takes off an item total (Rial). Never more than the items themselves, capped by
 * maxDiscount for percentages, and rounded down to whole Toman (10 Rial).
 */
export function discountAmount(rule: { type: DiscountType, value: number, maxDiscount: number | null }, subtotal: number): number {
  if (subtotal <= 0) return 0
  let amount = rule.type === 'percent' ? Math.floor((subtotal * rule.value) / 100) : rule.value
  if (rule.type === 'percent' && rule.maxDiscount !== null) amount = Math.min(amount, rule.maxDiscount)
  amount = Math.min(amount, subtotal)
  return Math.floor(amount / 10) * 10
}

/** "۲۰٪ (حداکثر ۵۰۰٬۰۰۰ تومان)" / "۱۰۰٬۰۰۰ تومان" — for admin lists and checkout. */
export function describeDiscount(rule: { type: DiscountType, value: number, maxDiscount: number | null }): string {
  const fa = new Intl.NumberFormat('fa-IR')
  if (rule.type === 'fixed') return `${fa.format(Math.floor(rule.value / 10))} تومان`
  return `${fa.format(rule.value)}٪${rule.maxDiscount !== null ? ` (حداکثر ${fa.format(Math.floor(rule.maxDiscount / 10))} تومان)` : ''}`
}
