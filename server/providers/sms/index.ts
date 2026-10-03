import { createConsoleSms } from './console'
import { createKavenegarSms } from './kavenegar'
import type { SmsProvider } from './types'

export interface SmsConfig {
  smsProvider: string
  kavenegarApiKey: string
  kavenegarOtpTemplate: string
  kavenegarSender: string
}

/** Picks the SMS implementation from config. Add new providers here. */
export function createSmsProvider(config: SmsConfig): SmsProvider {
  switch (config.smsProvider) {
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
