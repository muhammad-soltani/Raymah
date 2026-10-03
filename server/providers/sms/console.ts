import type { SmsProvider } from './types'

/** Development provider: prints messages to the server log instead of sending them. */
export function createConsoleSms(): SmsProvider {
  return {
    name: 'console',
    async sendOtp(phone, code) {
      console.info(`[sms:console] OTP for ${phone}: ${code}`)
    },
    async sendMessage(phone, text) {
      console.info(`[sms:console] to ${phone}: ${text}`)
    },
  }
}
