/**
 * Ways a customer can pay. Online gateways redirect to a bank/fintech page; `card_to_card`
 * is an offline transfer that an admin confirms by hand. `fake` exists only in development.
 */
export const PAYMENT_METHODS = ['zarinpal', 'snapppay', 'torobpay', 'digipay', 'card_to_card', 'fake'] as const
export type PaymentMethod = typeof PAYMENT_METHODS[number]

export const ONLINE_PAYMENT_METHODS = ['zarinpal', 'snapppay', 'torobpay', 'digipay', 'fake'] as const satisfies readonly PaymentMethod[]

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  zarinpal: 'پرداخت آنلاین (زرین‌پال)',
  snapppay: 'اسنپ‌پی — خرید اقساطی',
  torobpay: 'ترب‌پی — خرید اقساطی',
  digipay: 'دیجی‌پی',
  card_to_card: 'کارت به کارت',
  fake: 'درگاه آزمایشی',
}

export const PAYMENT_METHOD_DESCRIPTIONS: Record<PaymentMethod, string> = {
  zarinpal: 'پرداخت با همه کارت‌های بانکی عضو شتاب',
  snapppay: 'پرداخت اقساطی با اعتبار اسنپ‌پی',
  torobpay: 'پرداخت در چهار قسط با اعتبار ترب‌پی',
  digipay: 'پرداخت با کیف پول، کارت بانکی یا اعتبار دیجی‌پی',
  card_to_card: 'واریز به کارت فروشگاه و ثبت اطلاعات واریز؛ سفارش پس از تأیید پرداخت پردازش می‌شود',
  fake: 'فقط برای آزمایش — پولی جابه‌جا نمی‌شود',
}

/** Status of one payment attempt. `review` = card-to-card details submitted, waiting for an admin. */
export const PAYMENT_ATTEMPT_STATUSES = ['pending', 'verifying', 'review', 'paid', 'failed'] as const
export type PaymentAttemptStatus = typeof PAYMENT_ATTEMPT_STATUSES[number]

export const PAYMENT_ATTEMPT_LABELS: Record<PaymentAttemptStatus, string> = {
  pending: 'در انتظار',
  verifying: 'در حال بررسی',
  review: 'در انتظار تأیید',
  paid: 'موفق',
  failed: 'ناموفق',
}

/** Default hours an unpaid card-to-card order keeps its stock reserved. */
export const DEFAULT_CARD_RESERVE_HOURS = 24
