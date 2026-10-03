import { z } from 'zod'
import { ORDER_STATUSES } from '../utils/order-status'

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

export const checkoutSchema = z.object({
  addressId: z.uuid('یک نشانی برای ارسال انتخاب کنید.'),
  note: z.string().trim().max(500).nullish().transform(v => v || null),
})

export const orderListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1).catch(1),
  perPage: z.coerce.number().int().min(1).max(50).default(10).catch(10),
})

export const adminOrderListQuerySchema = z.object({
  q: z.string().trim().max(50).optional(),
  status: z.enum(ORDER_STATUSES).optional().catch(undefined),
  page: z.coerce.number().int().min(1).default(1).catch(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20).catch(20),
})

export const orderStatusChangeSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  note: z.string().trim().max(500).nullish().transform(v => v || null),
  trackingCode: z.string().trim().max(100).nullish().transform(v => v || null),
})

export type GuestCartItem = z.output<typeof guestCartSchema>['items'][number]
