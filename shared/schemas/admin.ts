import { z } from 'zod'
import { isValidCardNumber, isValidSheba, normalizeDigits, normalizeSheba } from '../utils/bank'
import { HEX_COLOR } from '../utils/color'
import { PAYMENT_METHODS } from '../utils/payment-methods'
import { ALL_PERMISSIONS } from '../utils/permissions'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاریخ نامعتبر است.')

export const reportRangeSchema = z.object({ from: isoDate, to: isoDate })
  .refine(r => r.from <= r.to, { message: 'تاریخ شروع باید قبل از تاریخ پایان باشد.', path: ['from'] })
  .refine(r => (Date.parse(r.to) - Date.parse(r.from)) / 86_400_000 <= 366, { message: 'بازه حداکثر یک سال است.', path: ['to'] })

export const adminUserListQuerySchema = z.object({
  q: z.string().trim().max(50).optional(),
  role: z.string().trim().max(50).optional(),
  status: z.enum(['active', 'blocked']).optional().catch(undefined),
  page: z.coerce.number().int().min(1).default(1).catch(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20).catch(20),
})

export const userStatusSchema = z.object({ status: z.enum(['active', 'blocked']) })
export const userRolesSchema = z.object({ roleIds: z.array(z.number().int().positive()).max(20) })

export const roleInputSchema = z.object({
  name: z.string().trim().min(2, 'نام نقش را وارد کنید.').max(50),
  permissions: z.array(z.enum(ALL_PERMISSIONS as [string, ...string[]])).max(ALL_PERMISSIONS.length),
})

const optionalUrl = z.union([z.literal(''), z.url('آدرس معتبر نیست.').refine(v => /^https?:\/\//.test(v), 'آدرس باید با http شروع شود.')])
  .default('')
const color = z.string().regex(HEX_COLOR, 'کد رنگ نامعتبر است.')
const rial = z.number().int().min(0).max(1_000_000_000)

export const storeSettingsSchema = z.object({
  name: z.string().trim().min(2, 'نام فروشگاه را وارد کنید.').max(50),
  nameEn: z.string().trim().min(2).max(50),
  tagline: z.string().trim().max(100).default(''),
  /** A path on this site, e.g. a media-library image (/media/…) or /logo.jpg. */
  logo: z.string().trim().regex(/^\/[\w\-./]+$/, 'آدرس لوگو نامعتبر است.'),
  logoSmall: z.string().trim().regex(/^\/[\w\-./]+$/, 'آدرس لوگو نامعتبر است.'),
  contact: z.object({
    phone: z.string().trim().max(30).default(''),
    email: z.union([z.literal(''), z.email('ایمیل معتبر نیست.')]).default(''),
    address: z.string().trim().max(300).default(''),
  }),
  social: z.object({ eitaa: optionalUrl, instagram: optionalUrl, telegram: optionalUrl, website: optionalUrl }),
  theme: z.object({ primaryColor: color, secondaryColor: color, accentColor: color }),
  seo: z.object({
    defaultTitle: z.string().trim().min(2).max(70),
    defaultDescription: z.string().trim().min(10, 'توضیحات را کامل‌تر بنویسید.').max(170),
  }),
  shipping: z.object({ flatFee: rial, freeOver: rial.nullable() }),
})

export type StoreSettingsInput = z.output<typeof storeSettingsSchema>
export type RoleInput = z.output<typeof roleInputSchema>

const bankDigits = (v: string) => normalizeDigits(v)

/** Payment methods page: which methods are offered, and the card for card-to-card. */
export const paymentSettingsSchema = z.object({
  enabled: z.partialRecord(z.enum(PAYMENT_METHODS), z.boolean()),
  cardToCard: z.object({
    cardNumber: z.string().transform(bankDigits).refine(v => v === '' || isValidCardNumber(v), 'شماره کارت معتبر نیست (۱۶ رقم).'),
    holderName: z.string().trim().max(80).default(''),
    bankName: z.string().trim().max(50).default(''),
    sheba: z.string().transform(normalizeSheba).refine(v => v === '' || isValidSheba(v), 'شماره شبا معتبر نیست (IR و ۲۴ رقم).'),
    instructions: z.string().trim().max(500).default(''),
    reserveHours: z.number().int().min(1, 'حداقل ۱ ساعت.').max(168, 'حداکثر ۱۶۸ ساعت (یک هفته).'),
  }),
})

export type PaymentSettingsInput = z.output<typeof paymentSettingsSchema>

export const integrationSettingsSchema = z.object({
  torob: z.object({ enabled: z.boolean() }),
  digikala: z.object({
    enabled: z.boolean(),
    syncPrice: z.boolean(),
    syncStock: z.boolean(),
    priceMarkupPercent: z.number().min(0, 'حداقل ۰٪.').max(100, 'حداکثر ۱۰۰٪.'),
  }),
})

export type IntegrationSettingsInput = z.output<typeof integrationSettingsSchema>
