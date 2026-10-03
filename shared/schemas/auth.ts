import { z } from 'zod'
import { normalizeIranianMobile, toEnglishDigits } from '../utils/phone'

export const phoneSchema = z.string().trim().transform((value, ctx) => {
  const phone = normalizeIranianMobile(value)
  if (!phone) {
    ctx.addIssue({ code: 'custom', message: 'شماره موبایل معتبر نیست.' })
    return z.NEVER
  }
  return phone
})

export const otpCodeSchema = z.string().trim()
  .transform(toEnglishDigits)
  .pipe(z.string().regex(/^\d{5}$/, 'کد تأیید باید ۵ رقم باشد.'))

export const passwordSchema = z.string()
  .min(8, 'رمز عبور باید حداقل ۸ کاراکتر باشد.')
  .max(128, 'رمز عبور بیش از حد طولانی است.')

const nameSchema = z.string().trim().min(2, 'حداقل ۲ حرف وارد کنید.').max(50, 'حداکثر ۵۰ حرف.')

export const otpRequestSchema = z.object({
  phone: phoneSchema,
  purpose: z.enum(['login', 'reset_password']).default('login'),
})

export const otpVerifySchema = z.object({
  phone: phoneSchema,
  code: otpCodeSchema,
  /** Used only when the phone has no account yet (registration). */
  firstName: nameSchema.optional(),
  lastName: nameSchema.optional(),
})

export const passwordLoginSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(1, 'رمز عبور را وارد کنید.').max(128),
})

export const passwordResetSchema = z.object({
  phone: phoneSchema,
  code: otpCodeSchema,
  password: passwordSchema,
})

export const profileUpdateSchema = z.object({
  firstName: nameSchema,
  lastName: nameSchema,
  email: z.union([z.literal(''), z.email('ایمیل معتبر نیست.')]).transform(v => v || null),
})

export const passwordChangeSchema = z.object({
  currentPassword: z.string().max(128).optional(),
  newPassword: passwordSchema,
})

export const addressSchema = z.object({
  title: z.string().trim().min(1, 'عنوان را وارد کنید.').max(50),
  recipientName: z.string().trim().min(2, 'نام گیرنده را وارد کنید.').max(100),
  recipientPhone: phoneSchema,
  province: z.string().trim().min(2, 'استان را وارد کنید.').max(50),
  city: z.string().trim().min(2, 'شهر را وارد کنید.').max(50),
  postalCode: z.string().trim().transform(toEnglishDigits).pipe(z.string().regex(/^\d{10}$/, 'کد پستی باید ۱۰ رقم باشد.')),
  addressLine: z.string().trim().min(10, 'نشانی کامل را وارد کنید.').max(500),
  isDefault: z.boolean().default(false),
})

export type OtpRequestInput = z.input<typeof otpRequestSchema>
export type AddressInput = z.output<typeof addressSchema>
export type ProfileUpdateInput = z.output<typeof profileUpdateSchema>
