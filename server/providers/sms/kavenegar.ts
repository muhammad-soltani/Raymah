import { SmsError, type SmsProvider } from './types'

interface KavenegarOptions {
  apiKey: string
  /** Name of a "verify lookup" template defined in the Kavenegar panel, containing %token. */
  otpTemplate: string
  /** Optional dedicated sender line for plain messages. */
  sender?: string
}

interface KavenegarResponse {
  return: { status: number, message: string }
}

const BASE_URL = 'https://api.kavenegar.com/v1'

/** https://kavenegar.com/rest.html — verify/lookup for OTP, sms/send for messages. */
export function createKavenegarSms(options: KavenegarOptions): SmsProvider {
  if (!options.apiKey) throw new SmsError('Kavenegar API key is not configured')

  async function call(path: string, params: Record<string, string>) {
    try {
      const res = await $fetch<KavenegarResponse>(`${BASE_URL}/${options.apiKey}/${path}`, {
        method: 'POST',
        body: new URLSearchParams(params),
        timeout: 10_000,
        retry: 1,
      })
      if (res.return.status !== 200) throw new SmsError(`Kavenegar error ${res.return.status}: ${res.return.message}`)
    } catch (error) {
      if (error instanceof SmsError) throw error
      // Never include the URL in the message: it contains the API key.
      const status = (error as { statusCode?: number }).statusCode
      throw new SmsError(`Kavenegar request failed${status ? ` (HTTP ${status})` : ''}`)
    }
  }

  return {
    name: 'kavenegar',
    async send(phone, { template, args, text }) {
      // Login codes use the Verify (lookup) template; other messages are sent as plain text.
      if (template === 'otp') {
        if (!options.otpTemplate) throw new SmsError('Kavenegar OTP template is not configured')
        await call('verify/lookup.json', { receptor: phone, token: args[0]!, template: options.otpTemplate })
        return
      }
      await call('sms/send.json', { receptor: phone, message: text, ...(options.sender ? { sender: options.sender } : {}) })
    },
  }
}
