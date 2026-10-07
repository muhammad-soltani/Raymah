import type { SmsProvider } from './types'

/** Development provider: prints messages to the server log instead of sending them. */
export function createConsoleSms(): SmsProvider {
  return {
    name: 'console',
    async send(phone, { template, text }) {
      console.info(`[sms:console] ${template} to ${phone}:\n${text}`)
    },
  }
}
