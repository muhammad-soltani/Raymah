import { SmsError, type SmsProvider } from './types'

interface MelipayamakOptions {
  username: string
  /** Panel password, or the API key from the panel's "web service" page (works in its place). */
  password: string
  /** Id (bodyId) of an approved pattern in the panel whose text contains {0} for the code. */
  otpBodyId: string
  /** Dedicated sender line for plain messages (order notifications). Without it they are skipped. */
  sender?: string
  /** Overrides the API address (tests). */
  baseUrl?: string
}

interface MelipayamakResponse {
  /** recId on success, an error code otherwise. */
  Value: string
  RetStatus: number
  StrRetStatus: string
}

const BASE_URL = 'https://rest.payamak-panel.com/api/SendSMS'

/**
 * https://www.melipayamak.com/api/ — REST web service.
 * OTP uses BaseServiceNumber (approved pattern on the shared service line, delivered even to
 * numbers that block ads); plain messages use SendSMS from the store's own line.
 */
export function createMelipayamakSms(options: MelipayamakOptions): SmsProvider {
  if (!options.username || !options.password) throw new SmsError('Melipayamak username and password (or API key) are not configured')

  async function call(method: string, params: Record<string, string>) {
    let res: MelipayamakResponse
    try {
      res = await $fetch<MelipayamakResponse>(`${options.baseUrl ?? BASE_URL}/${method}`, {
        method: 'POST',
        body: new URLSearchParams({ username: options.username, password: options.password, ...params }),
        // Parse as JSON whatever content type the panel answers with.
        responseType: 'json',
        timeout: 10_000,
        retry: 1,
      })
    } catch (error) {
      // Never include the request body in the message: it contains the password.
      const status = (error as { statusCode?: number }).statusCode
      throw new SmsError(`Melipayamak request failed${status ? ` (HTTP ${status})` : ''}`)
    }
    // Success returns a long recId; failures return a short code (e.g. 0 = wrong credentials, 11 = blocked text).
    const value = String(res?.Value ?? '')
    if (res?.RetStatus !== 1 || /^-?\d{1,3}$/.test(value)) {
      throw new SmsError(`Melipayamak error ${value || res?.RetStatus}: ${res?.StrRetStatus ?? 'unknown'}`)
    }
  }

  return {
    name: 'melipayamak',
    async sendOtp(phone, code) {
      if (!options.otpBodyId) throw new SmsError('Melipayamak OTP pattern (bodyId) is not configured')
      await call('BaseServiceNumber', { to: phone, bodyId: options.otpBodyId, text: code })
    },
    async sendMessage(phone, text) {
      if (!options.sender) throw new SmsError('Melipayamak sender line is not configured; notification not sent')
      await call('SendSMS', { to: phone, from: options.sender, text, isFlash: 'false' })
    },
  }
}
