import type { SmsTemplateKey } from '#shared/utils/sms-templates'

/**
 * SMS abstraction. Every message is one of the templates in shared/utils/sms-templates.ts:
 * providers with patterns (Melipayamak) send the pattern code and `args`; others send `text`,
 * the template already rendered with those values.
 */
export interface SmsProvider {
  readonly name: string
  send(phone: string, message: { template: SmsTemplateKey, args: string[], text: string }): Promise<void>
}

export class SmsError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'SmsError'
  }
}
