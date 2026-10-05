import type { PaymentSettingsInput } from '#shared/schemas/admin'
import type { AdminPaymentSettings, PaymentSettings } from '#shared/types/admin'
import type { CardToCardInfo, CheckoutPaymentMethod } from '#shared/types/commerce'
import {
  DEFAULT_CARD_RESERVE_HOURS, PAYMENT_METHOD_DESCRIPTIONS, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type PaymentMethod,
} from '#shared/utils/payment-methods'
import { settings } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'

const SETTINGS_KEY = 'payments'

const DEFAULTS: PaymentSettings = {
  // Zarinpal was the only gateway before methods became switchable; keep it on for existing shops.
  enabled: { zarinpal: true, fake: true },
  cardToCard: { cardNumber: '', holderName: '', bankName: '', sheba: '', instructions: '', reserveHours: DEFAULT_CARD_RESERVE_HOURS },
}

/** Environment variables each gateway needs; shown to the admin when a gateway is not set up. */
const GATEWAY_ENV: Partial<Record<PaymentMethod, string>> = {
  zarinpal: 'NUXT_ZARINPAL_MERCHANT_ID',
  snapppay: 'NUXT_SNAPPPAY_BASE_URL، NUXT_SNAPPPAY_USERNAME، NUXT_SNAPPPAY_PASSWORD، NUXT_SNAPPPAY_CLIENT_ID، NUXT_SNAPPPAY_CLIENT_SECRET',
  torobpay: 'NUXT_TOROBPAY_USERNAME، NUXT_TOROBPAY_PASSWORD، NUXT_TOROBPAY_CLIENT_ID، NUXT_TOROBPAY_CLIENT_SECRET',
  digipay: 'NUXT_DIGIPAY_USERNAME، NUXT_DIGIPAY_PASSWORD، NUXT_DIGIPAY_CLIENT_ID، NUXT_DIGIPAY_CLIENT_SECRET',
}

export async function getPaymentSettings(): Promise<PaymentSettings> {
  const row = await useAppContext().db.query.settings.findFirst({ where: (s, { eq }) => eq(s.key, SETTINGS_KEY) })
  const stored = (row?.value ?? {}) as Partial<PaymentSettings>
  return {
    enabled: { ...DEFAULTS.enabled, ...stored.enabled },
    cardToCard: { ...DEFAULTS.cardToCard, ...stored.cardToCard },
  }
}

function isConfigured(method: PaymentMethod, s: PaymentSettings): boolean {
  if (method === 'card_to_card') return Boolean(s.cardToCard.cardNumber && s.cardToCard.holderName)
  return useAppContext().gateways.has(method)
}

/** Methods offered at checkout, in display order: switched on by the admin and set up. */
export async function enabledMethods(s?: PaymentSettings): Promise<PaymentMethod[]> {
  const current = s ?? await getPaymentSettings()
  return PAYMENT_METHODS.filter(m => current.enabled[m] === true && isConfigured(m, current))
}

export async function getAdminPaymentSettings(): Promise<AdminPaymentSettings> {
  const s = await getPaymentSettings()
  const { gateways } = useAppContext()
  return {
    // The development gateway is listed only where it exists.
    methods: PAYMENT_METHODS.filter(m => m !== 'fake' || gateways.has('fake')).map((method) => {
      const configured = isConfigured(method, s)
      return {
        method,
        label: PAYMENT_METHOD_LABELS[method],
        description: PAYMENT_METHOD_DESCRIPTIONS[method],
        enabled: s.enabled[method] === true && configured,
        configured,
        setupHint: configured
          ? null
          : method === 'card_to_card'
            ? 'شماره کارت و نام صاحب حساب را در بخش «کارت به کارت» وارد کنید.'
            : `اطلاعات اتصال در فایل .env سرور تنظیم نشده است: ${GATEWAY_ENV[method] ?? ''}`,
      }
    }),
    cardToCard: s.cardToCard,
  }
}

export async function savePaymentSettings(input: PaymentSettingsInput) {
  // Store every method explicitly, so one left out is off rather than back to its default.
  const next: PaymentSettings = {
    enabled: Object.fromEntries(PAYMENT_METHODS.map(m => [m, input.enabled[m] === true])),
    cardToCard: input.cardToCard,
  }
  const fields: Record<string, string> = {}
  for (const method of PAYMENT_METHODS) {
    if (next.enabled[method] && !isConfigured(method, next)) {
      fields[`enabled.${method}`] = method === 'card_to_card'
        ? 'برای فعال‌کردن کارت به کارت، شماره کارت و نام صاحب حساب را وارد کنید.'
        : `«${PAYMENT_METHOD_LABELS[method]}» هنوز روی سرور تنظیم نشده است.`
    }
  }
  if (Object.keys(fields).length) throw new AppError('VALIDATION_ERROR', Object.values(fields)[0], fields)

  await useAppContext().db.insert(settings).values({ key: SETTINGS_KEY, value: next })
    .onConflictDoUpdate({ target: settings.key, set: { value: next, updatedAt: new Date() } })
  return getAdminPaymentSettings()
}

/**
 * Methods for the checkout page, for an order of `amount` Rial. Gateways that judge the customer's
 * credit (SnappPay) are asked live; a slow or failing check marks the method unavailable rather
 * than blocking checkout.
 */
export async function checkoutMethods(amount: number): Promise<CheckoutPaymentMethod[]> {
  const { gateways } = useAppContext()
  const s = await getPaymentSettings()
  return Promise.all((await enabledMethods(s)).map(async (method): Promise<CheckoutPaymentMethod> => {
    const base = { method, label: PAYMENT_METHOD_LABELS[method], description: PAYMENT_METHOD_DESCRIPTIONS[method], available: true, note: null }
    if (method === 'card_to_card') return { ...base, note: `مهلت واریز: ${s.cardToCard.reserveHours.toLocaleString('fa-IR')} ساعت` }
    const gateway = gateways.get(method)
    if (!gateway?.checkEligibility) return base
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([
        gateway.checkEligibility(amount),
        new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('timeout')), 8000))),
      ]).finally(() => clearTimeout(timer))
      return { ...base, available: result.eligible, note: result.title || (result.eligible ? null : 'برای این مبلغ در دسترس نیست.') }
    } catch (error) {
      console.error(`[payment:${method}] eligibility check failed`, error)
      return { ...base, available: false, note: 'در حال حاضر در دسترس نیست.' }
    }
  }))
}

/** Rejects a method the customer may not use now (switched off, not set up, or unknown). */
export async function assertMethodEnabled(method: PaymentMethod) {
  if (!(await enabledMethods()).includes(method)) {
    throw new AppError('VALIDATION_ERROR', 'این روش پرداخت در حال حاضر فعال نیست. روش دیگری انتخاب کنید.', { paymentMethod: 'این روش پرداخت فعال نیست.' })
  }
}

export async function cardToCardInfo(): Promise<CardToCardInfo> {
  const { cardToCard: c } = await getPaymentSettings()
  return { cardNumber: c.cardNumber, holderName: c.holderName, bankName: c.bankName, sheba: c.sheba, instructions: c.instructions }
}
