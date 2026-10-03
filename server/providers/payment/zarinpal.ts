import { PaymentGatewayError, type PaymentGateway } from './types'

interface ZarinpalOptions {
  merchantId: string
  sandbox: boolean
}

interface ZarinpalResponse<T> {
  data: T | []
  errors: { code: number, message: string } | []
}

/** Zarinpal REST API v4 — https://www.zarinpal.com/docs/paymentGateway/ */
export function createZarinpalGateway(options: ZarinpalOptions): PaymentGateway {
  if (!options.merchantId) throw new PaymentGatewayError('Zarinpal merchant id is not configured')
  const host = options.sandbox ? 'https://sandbox.zarinpal.com' : 'https://payment.zarinpal.com'

  async function post<T>(path: string, body: Record<string, unknown>) {
    try {
      return await $fetch<ZarinpalResponse<T>>(`${host}/pg/v4/payment/${path}`, {
        method: 'POST',
        body: { merchant_id: options.merchantId, ...body },
        headers: { accept: 'application/json' },
        timeout: 15_000,
        // Zarinpal returns errors with HTTP 4xx and a JSON body; read it instead of throwing.
        ignoreResponseError: true,
      })
    } catch (error) {
      throw new PaymentGatewayError('Zarinpal request failed', { cause: error })
    }
  }

  const errorOf = (res: ZarinpalResponse<unknown>) =>
    Array.isArray(res.errors) ? 'unknown error' : `${res.errors.code}: ${res.errors.message}`

  return {
    name: 'zarinpal',

    async createPayment({ amount, description, callbackUrl, mobile }) {
      const res = await post<{ code: number, authority: string }>('request.json', {
        amount,
        currency: 'IRR',
        description,
        callback_url: callbackUrl,
        ...(mobile ? { metadata: { mobile } } : {}),
      })
      if (Array.isArray(res.data) || res.data.code !== 100) {
        throw new PaymentGatewayError(`Zarinpal request rejected (${errorOf(res)})`)
      }
      return { authority: res.data.authority, redirectUrl: `${host}/pg/StartPay/${res.data.authority}` }
    },

    parseCallback(query) {
      const authority = typeof query.Authority === 'string' ? query.Authority : null
      return { authority, cancelled: query.Status !== 'OK' }
    },

    async verifyPayment({ authority, amount }) {
      const res = await post<{ code: number, ref_id: number, card_pan: string }>('verify.json', { amount, authority })
      // 100 = verified now, 101 = already verified earlier (still a success).
      if (!Array.isArray(res.data) && (res.data.code === 100 || res.data.code === 101)) {
        return { success: true, refId: String(res.data.ref_id), cardPan: res.data.card_pan ?? null, raw: res }
      }
      return { success: false, message: errorOf(res), raw: res }
    },
  }
}
