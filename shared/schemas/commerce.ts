import { z } from 'zod'
import { DISCOUNT_CODE_PATTERN, normalizeDiscountCode } from '../utils/discount'
import { ORDER_STATUSES } from '../utils/order-status'
import { toEnglishDigits } from '../utils/phone'
import { PAYMENT_METHODS } from '../utils/payment-methods'

export const MAX_QUANTITY_PER_ITEM = 10

const quantity = z.number().int().min(1, 'تعداد باید حداقل ۱ باشد.').max(MAX_QUANTITY_PER_ITEM, `حداکثر ${MAX_QUANTITY_PER_ITEM} عدد از هر کالا.`)

export const cartAddSchema = z.object({
  variantId: z.uuid(),
  quantity: quantity.default(1),
})

export const cartUpdateSchema = z.object({ quantity })

/** Guest cart kept in the browser; sent for pricing or merged after login. */
export const guestCartSchema = z.object({
  items: z.array(z.object({ variantId: z.uuid(), quantity })).max(50),
})

const paymentMethod = z.enum(PAYMENT_METHODS, 'یک روش پرداخت انتخاب کنید.')

export const checkoutSchema = z.object({
  addressId: z.uuid('یک نشانی برای ارسال انتخاب کنید.'),
  paymentMethod,
  /** Optional discount code; re-checked when the order is placed. */
  discountCode: z.string().max(40).nullish().transform(v => (v ? normalizeDiscountCode(v) : null)),
  note: z.string().trim().max(500).nullish().transform(v => v || null),
})

/** "Pay again": optionally switch to another method. */
export const retryPaymentSchema = z.object({ paymentMethod: paymentMethod.optional() })

const digits = (min: number, max: number, message: string) =>
  z.string().transform(v => toEnglishDigits(v).replace(/[\s\-]/g, '')).pipe(z.string().regex(new RegExp(`^\\d{${min},${max}}$`), message))

/** Card-to-card: what the customer reports after transferring. */
export const cardReceiptSchema = z.object({
  referenceNumber: digits(4, 30, 'شماره پیگیری را به‌صورت عددی وارد کنید.'),
  cardLast4: digits(4, 4, 'چهار رقم آخر کارت را وارد کنید.'),
  paidAt: z.string().trim().min(4, 'تاریخ و ساعت واریز را وارد کنید.').max(40),
  note: z.string().trim().max(300).nullish().transform(v => v || null),
})

export const cardReviewSchema = z.object({
  paymentId: z.uuid(),
  approve: z.boolean(),
  note: z.string().trim().max(300).nullish().transform(v => v || null),
}).refine(v => v.approve || v.note, { message: 'دلیل رد پرداخت را بنویسید؛ برای مشتری نمایش داده می‌شود.', path: ['note'] })

export const orderListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1).catch(1),
  perPage: z.coerce.number().int().min(1).max(50).default(10).catch(10),
})

export const adminOrderListQuerySchema = z.object({
  q: z.string().trim().max(50).optional(),
  status: z.enum(ORDER_STATUSES).optional().catch(undefined),
  /** Only orders with card-to-card details waiting for review. */
  awaitingReview: z.enum(['1', 'true']).transform(() => true).optional().catch(undefined),
  page: z.coerce.number().int().min(1).default(1).catch(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20).catch(20),
})

export const orderStatusChangeSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  note: z.string().trim().max(500).nullish().transform(v => v || null),
  trackingCode: z.string().trim().max(100).nullish().transform(v => v || null),
})

export type CardReceiptInput = z.output<typeof cardReceiptSchema>
export type GuestCartItem = z.output<typeof guestCartSchema>['items'][number]

const discountCodeInput = z.string().transform(normalizeDiscountCode)
  .pipe(z.string().regex(DISCOUNT_CODE_PATTERN, 'کد تخفیف نامعتبر است.'))

/** Checkout: check a code against the current cart. */
export const discountQuoteSchema = z.object({ code: discountCodeInput })
