import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { and, count, desc, eq, gt, isNull, lt } from 'drizzle-orm'
import { renderSmsTemplate } from '#shared/utils/sms-templates'
import { otpCodes } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { getStoreConfig } from '../utils/store-config'

export type OtpPurpose = 'login' | 'reset_password'

export const OTP_POLICY = {
  ttlSeconds: 120,
  resendCooldownSeconds: 60,
  maxVerifyAttempts: 5,
  maxPerPhonePerHour: 5,
  maxPerIpPerHour: 20,
} as const

function hashCode(secret: string, phone: string, purpose: OtpPurpose, code: string) {
  return createHmac('sha256', secret).update(`${purpose}:${phone}:${code}`).digest('hex')
}

export function generateOtpCode(): string {
  return String(randomInt(10_000, 100_000))
}

interface RequestOtpOptions {
  phone: string
  purpose: OtpPurpose
  ip?: string | null
  /** When false the request is rate-limited and recorded but no SMS is sent (avoids account enumeration). */
  send?: boolean
}

/** Issues a new code for phone+purpose after enforcing cooldown and hourly limits. */
export async function requestOtp({ phone, purpose, ip = null, send = true }: RequestOtpOptions) {
  const { db, sms, authSecret } = useAppContext()
  const now = Date.now()
  const hourAgo = new Date(now - 3_600_000)

  const [latest] = await db.select({ createdAt: otpCodes.createdAt }).from(otpCodes)
    .where(eq(otpCodes.phone, phone)).orderBy(desc(otpCodes.createdAt)).limit(1)
  if (latest) {
    const waitSeconds = Math.ceil(OTP_POLICY.resendCooldownSeconds - (now - latest.createdAt.getTime()) / 1000)
    if (waitSeconds > 0) {
      throw new AppError('RATE_LIMITED', `لطفاً ${waitSeconds} ثانیه دیگر دوباره تلاش کنید.`)
    }
  }

  const [perPhone] = await db.select({ n: count() }).from(otpCodes)
    .where(and(eq(otpCodes.phone, phone), gt(otpCodes.createdAt, hourAgo)))
  if ((perPhone?.n ?? 0) >= OTP_POLICY.maxPerPhonePerHour) throw new AppError('RATE_LIMITED')

  if (ip) {
    const [perIp] = await db.select({ n: count() }).from(otpCodes)
      .where(and(eq(otpCodes.ip, ip), gt(otpCodes.createdAt, hourAgo)))
    if ((perIp?.n ?? 0) >= OTP_POLICY.maxPerIpPerHour) throw new AppError('RATE_LIMITED')
  }

  const code = generateOtpCode()

  // A new code invalidates any earlier unused code for the same purpose.
  await db.update(otpCodes).set({ consumedAt: new Date() })
    .where(and(eq(otpCodes.phone, phone), eq(otpCodes.purpose, purpose), isNull(otpCodes.consumedAt)))

  await db.insert(otpCodes).values({
    phone,
    purpose,
    ip,
    codeHash: hashCode(authSecret, phone, purpose, code),
    expiresAt: new Date(now + OTP_POLICY.ttlSeconds * 1000),
  })

  if (send) {
    try {
      const { name } = await getStoreConfig()
      await sms.send(phone, { template: 'otp', args: [code], text: renderSmsTemplate('otp', name, [code]) })
    } catch (error) {
      console.error('[otp] SMS delivery failed', error)
      throw new AppError('INTERNAL_ERROR', 'ارسال پیامک ناموفق بود. لطفاً دوباره تلاش کنید.')
    }
  }

  return { expiresIn: OTP_POLICY.ttlSeconds, resendIn: OTP_POLICY.resendCooldownSeconds }
}

const INVALID_CODE = 'کد تأیید نادرست است یا منقضی شده.'

/** Verifies and consumes a code. Throws VALIDATION_ERROR on any failure. */
export async function verifyOtp(phone: string, purpose: OtpPurpose, code: string): Promise<void> {
  const { db, authSecret } = useAppContext()

  const [otp] = await db.select().from(otpCodes)
    .where(and(
      eq(otpCodes.phone, phone),
      eq(otpCodes.purpose, purpose),
      isNull(otpCodes.consumedAt),
      gt(otpCodes.expiresAt, new Date()),
    ))
    .orderBy(desc(otpCodes.createdAt)).limit(1)

  if (!otp) throw new AppError('VALIDATION_ERROR', INVALID_CODE, { code: INVALID_CODE })

  if (otp.attempts >= OTP_POLICY.maxVerifyAttempts) {
    await db.update(otpCodes).set({ consumedAt: new Date() }).where(eq(otpCodes.id, otp.id))
    throw new AppError('RATE_LIMITED', 'تعداد تلاش‌ها بیش از حد مجاز است. کد جدید دریافت کنید.')
  }

  const expected = Buffer.from(otp.codeHash, 'hex')
  const actual = Buffer.from(hashCode(authSecret, phone, purpose, code), 'hex')

  if (!timingSafeEqual(expected, actual)) {
    await db.update(otpCodes).set({ attempts: otp.attempts + 1 }).where(eq(otpCodes.id, otp.id))
    throw new AppError('VALIDATION_ERROR', INVALID_CODE, { code: INVALID_CODE })
  }

  // Conditional update: if two requests race with the same code, only one consumes it.
  const consumed = await db.update(otpCodes).set({ consumedAt: new Date() })
    .where(and(eq(otpCodes.id, otp.id), isNull(otpCodes.consumedAt)))
    .returning({ id: otpCodes.id })
  if (consumed.length === 0) throw new AppError('VALIDATION_ERROR', INVALID_CODE, { code: INVALID_CODE })
}

/** Deletes codes older than a day, keeping the table small. */
export async function pruneOtpCodes() {
  const dayAgo = new Date(Date.now() - 86_400_000)
  await useAppContext().db.delete(otpCodes).where(lt(otpCodes.createdAt, dayAgo))
}
