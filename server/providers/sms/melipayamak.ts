import { SmsError, type SmsProvider } from './types'

interface MelipayamakOptions {
  /** API key from console.melipayamak.com (Developers → API key). */
  apiKey: string
  /** Id (bodyId) of an approved pattern on the shared service line whose text contains {0} for the code. */
  otpBodyId: string
  /** Dedicated sender line for plain messages (order notifications). Without it they are skipped. */
  sender?: string
  /** Overrides the API address (tests). */
  baseUrl?: string
}

interface MelipayamakResponse {
  /** Message id on success. */
  recId?: number | string | null
  /** Persian status text, e.g. «ارسال موفق بود» or an error description. */
  status?: string
}

const BASE_URL = 'https://console.melipayamak.com/api/send'

/** Real message ids are long numbers; small numbers are the provider's error codes. */
function accepted(res: MelipayamakResponse | undefined) {
  const recId = Number(res?.recId)
  if (Number.isFinite(recId) && recId > 1000) return true
  const status = String(res?.status ?? '')
  return /موفق|success/i.test(status) && !/ناموفق|fail/i.test(status)
}

/**
 * Melipayamak console REST API — authenticated by the API key in the URL.
 * OTP uses /shared (approved pattern on the shared service line, delivered even to numbers that
 * block ads); plain messages use /simple from the store's own line.
 */
export function createMelipayamakSms(options: MelipayamakOptions): SmsProvider {
  if (!options.apiKey) throw new SmsError('Melipayamak API key is not configured')

  async function call(path: 'shared' | 'simple', body: Record<string, unknown>) {
    let res: MelipayamakResponse
    try {
      res = await $fetch<MelipayamakResponse>(`${options.baseUrl ?? BASE_URL}/${path}/${encodeURIComponent(options.apiKey)}`, {
        method: 'POST',
        body,
        // Parse as JSON whatever content type the API answers with.
        responseType: 'json',
        timeout: 15_000,
      })
    } catch (error) {
      // Never include the URL or the error text in the message: the URL contains the API key.
      const e = error as { statusCode?: number, data?: MelipayamakResponse }
      throw new SmsError(`Melipayamak request failed${e.statusCode ? ` (HTTP ${e.statusCode})` : ''}${e.data?.status ? `: ${e.data.status}` : ''}`)
    }
    if (!accepted(res)) {
      throw new SmsError(`Melipayamak rejected the message (recId ${res?.recId ?? '—'}): ${res?.status ?? 'unknown'}`)
    }
  }

  return {
    name: 'melipayamak',
    async sendOtp(phone, code) {
      if (!options.otpBodyId) throw new SmsError('Melipayamak OTP pattern (bodyId) is not configured')
      await call('shared', { bodyId: Number(options.otpBodyId), to: phone, args: [code] })
    },
    async sendMessage(phone, text) {
      if (!options.sender) throw new SmsError('Melipayamak sender line is not configured; notification not sent')
      await call('simple', { from: options.sender, to: phone, text })
    },
  }
}
