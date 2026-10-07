/**
 * Every SMS the shop sends. Each is an approved pattern at the SMS provider: the provider holds
 * the text and we send only the pattern code and the values ({0}, {1}, …, in this order).
 * `text` is the same wording, used to register the pattern and to render it where no pattern is
 * used (console in development, Kavenegar's plain messages). {store} is the store name.
 */
export const SMS_TEMPLATES = {
  otp: {
    label: 'کد ورود',
    params: ['کد ۵ رقمی'],
    text: '{store}\nکد ورود شما: {0}\nاین کد را در اختیار دیگران قرار ندهید.',
  },
  order_paid: {
    label: 'پرداخت موفق سفارش',
    params: ['شماره سفارش'],
    text: '{store}\nسفارش {0} با موفقیت پرداخت شد و به‌زودی آماده ارسال می‌شود.\nسپاس از خرید شما',
  },
  order_shipped: {
    label: 'ارسال سفارش',
    params: ['شماره سفارش', 'کد رهگیری مرسوله'],
    text: '{store}\nسفارش {0} ارسال شد.\nکد رهگیری مرسوله: {1}',
  },
  order_cancelled: {
    label: 'لغو سفارش',
    params: ['شماره سفارش'],
    text: '{store}\nسفارش {0} لغو شد. اگر مبلغی پرداخت کرده‌اید، بازگردانده می‌شود.',
  },
  card_payment_rejected: {
    label: 'رد واریز کارت به کارت',
    params: ['شماره سفارش'],
    text: '{store}\nواریز کارت به کارت سفارش {0} تأیید نشد. لطفاً دلیل را در صفحه سفارش ببینید و اطلاعات درست را ثبت کنید.',
  },
} as const

export type SmsTemplateKey = keyof typeof SMS_TEMPLATES
export const SMS_TEMPLATE_KEYS = Object.keys(SMS_TEMPLATES) as SmsTemplateKey[]

/** The template's wording with the store name and values filled in. */
export function renderSmsTemplate(key: SmsTemplateKey, storeName: string, args: readonly string[]): string {
  return SMS_TEMPLATES[key].text
    .replace('{store}', storeName)
    .replace(/\{(\d)\}/g, (_, i: string) => args[Number(i)] ?? '')
}
