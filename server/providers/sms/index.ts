import { createConsoleSms } from './console'
import { createKavenegarSms } from './kavenegar'
import { createMelipayamakSms } from './melipayamak'
import type { SmsProvider } from './types'

export interface SmsConfig {
  smsProvider: string
  kavenegarApiKey: string
  kavenegarOtpTemplate: string
  kavenegarSender: string
  melipayamakApiKey: string
  melipayamakOtpBodyId: string
  melipayamakPatternOrderPaid: string
  melipayamakPatternOrderShipped: string
  melipayamakPatternOrderCancelled: string
  melipayamakPatternCardPaymentRejected: string
}

/** Picks the SMS implementation from config. Add new providers here. */
export function createSmsProvider(config: SmsConfig): SmsProvider {
  switch (config.smsProvider) {
    case 'melipayamak':
      // String(): Nuxt parses numeric-looking env values (pattern codes) into numbers.
      return createMelipayamakSms({
        apiKey: String(config.melipayamakApiKey),
        patterns: {
          otp: String(config.melipayamakOtpBodyId ?? ''),
          order_paid: String(config.melipayamakPatternOrderPaid ?? ''),
          order_shipped: String(config.melipayamakPatternOrderShipped ?? ''),
          order_cancelled: String(config.melipayamakPatternOrderCancelled ?? ''),
          card_payment_rejected: String(config.melipayamakPatternCardPaymentRejected ?? ''),
        },
      })
    case 'kavenegar':
      return createKavenegarSms({
        apiKey: config.kavenegarApiKey,
        otpTemplate: config.kavenegarOtpTemplate,
        sender: config.kavenegarSender || undefined,
      })
    case 'console':
      return createConsoleSms()
    default:
      throw new Error(`Unknown SMS provider: ${config.smsProvider}`)
  }
}

export type { SmsProvider } from './types'
export { SmsError } from './types'
