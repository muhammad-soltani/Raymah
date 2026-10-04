import { field, PaymentGatewayError, tokenCache, type PaymentGateway } from './types'

interface DigipayOptions {
  username: string
  password: string
  clientId: string
  clientSecret: string
  sandbox: boolean
  /**
   * Ticket type = which DigiPay products the customer may use. 11 (default) is the universal
   * page: wallet, bank card, and credit/BNPL when the contract includes them.
   */
  ticketType: number
  /** Overrides the API host (tests). */
  baseUrl?: string
}

interface DigipayResult {
  result?: { status?: number, message?: string, title?: string }
}

/** Ticket types paid on credit; DigiPay starts collecting instalments once delivery is reported. */
const CREDIT_TYPES = new Set([5, 13])
const KNOWN_TYPES = new Set([0, 5, 11, 13, 24])
const API_VERSION = '2022-02-02'

/**
 * DigiPay universal payment gateway (UPG) — https://www.mydigipay.com/developers/docs/upg/
 * Flow: ticket → customer pays on DigiPay → form POST to our callback → verify.
 * Credit/BNPL purchases are additionally reported as delivered when the order ships.
 */
export function createDigipayGateway(options: DigipayOptions): PaymentGateway {
  const missing = (['username', 'password', 'clientId', 'clientSecret'] as const).filter(k => !options[k])
  if (missing.length) throw new PaymentGatewayError(`DigiPay is missing: ${missing.join(', ')}`)
  const base = `${options.baseUrl ?? (options.sandbox ? 'https://uat.mydigipay.info' : 'https://api.mydigipay.com')}/digipay/api`

  const token = tokenCache(async () => {
    const form = new FormData()
    form.set('username', options.username)
    form.set('password', options.password)
    form.set('grant_type', 'password')
    try {
      const res = await $fetch<{ access_token?: string, expires_in?: number }>(`${base}/oauth/token`, {
        method: 'POST',
        headers: { Authorization: `Basic ${Buffer.from(`${options.clientId}:${options.clientSecret}`).toString('base64')}` },
        body: form,
        timeout: 15_000,
      })
      if (!res.access_token) throw new Error('no access_token in response')
      return { token: res.access_token, expiresIn: res.expires_in ?? 3600 }
    } catch (error) {
      throw new PaymentGatewayError('DigiPay login failed (check NUXT_DIGIPAY_* credentials)', { cause: error })
    }
  })

  async function post<T extends DigipayResult>(path: string, type: number, body: Record<string, unknown>, headers: Record<string, string> = {}) {
    const send = async () => $fetch.raw<T>(`${base}${path}`, {
      method: 'POST',
      query: { type },
      body,
      headers: { Authorization: `Bearer ${await token.get()}`, ...headers },
      timeout: 15_000,
      ignoreResponseError: true,
    })
    try {
      let res = await send()
      if (res.status === 401) {
        token.clear()
        res = await send()
      }
      return (res._data ?? {}) as T
    } catch (error) {
      if (error instanceof PaymentGatewayError) throw error
      throw new PaymentGatewayError(`DigiPay request failed (${path})`, { cause: error })
    }
  }

  const succeeded = (res: DigipayResult) => res.result?.status === 0
  const errorOf = (res: DigipayResult) => `${res.result?.status ?? '?'}: ${res.result?.message ?? res.result?.title ?? 'unknown error'}`

  return {
    name: 'digipay',

    async createPayment({ paymentId, amount, callbackUrl, mobile, orderNumber, items, storeName }) {
      const res = await post<DigipayResult & { ticket?: string, redirectUrl?: string }>('/tickets/business', options.ticketType, {
        amount,
        ...(mobile ? { cellNumber: mobile } : {}),
        providerId: paymentId,
        callbackUrl,
        // Required for the credit/BNPL products, which lend against the goods.
        basketDetailsDto: {
          basketId: String(orderNumber),
          items: items.map(i => ({
            productCode: i.code,
            brand: storeName,
            productType: 1, // durable goods
            count: i.quantity,
            categoryId: i.categoryId ?? '0',
          })),
        },
      }, { 'Agent': 'WEB', 'Digipay-Version': API_VERSION })
      if (!succeeded(res) || !res.redirectUrl) throw new PaymentGatewayError(`DigiPay ticket rejected (${errorOf(res)})`)
      return { authority: paymentId, redirectUrl: res.redirectUrl, meta: { ticket: res.ticket ?? null } }
    },

    // DigiPay posts a form: amount, providerId, trackingCode, result (SUCCESS | FAILURE), type.
    parseCallback(params) {
      return { authority: field(params, 'providerId'), cancelled: field(params, 'result') !== 'SUCCESS' }
    },

    async verifyPayment({ authority, amount, callback }) {
      const trackingCode = field(callback, 'trackingCode')
      // The customer may switch product inside DigiPay; verify against the one that actually paid.
      const type = Number(field(callback, 'type') ?? options.ticketType)
      if (!trackingCode) return { success: false, message: 'no trackingCode in callback', raw: { callback } }
      if (!KNOWN_TYPES.has(type)) return { success: false, message: `unknown ticket type ${type}`, raw: { callback } }

      const res = await post<DigipayResult & { trackingCode?: string, providerId?: string, amount?: number, rrn?: string, maskedPan?: string }>(
        '/purchases/verify', type, { trackingCode, providerId: authority },
      )
      if (!succeeded(res)) return { success: false, message: `verify: ${errorOf(res)}`, raw: res }
      if (res.providerId && res.providerId !== authority) return { success: false, message: 'providerId mismatch', raw: res }
      if (res.amount !== undefined && Number(res.amount) !== amount) return { success: false, message: `amount mismatch (${res.amount})`, raw: res }
      return {
        success: true,
        refId: res.trackingCode ?? trackingCode,
        cardPan: res.maskedPan ?? null,
        raw: res,
        meta: { ticketType: type, trackingCode: res.trackingCode ?? trackingCode, rrn: res.rrn ?? null },
      }
    },

    async reportShipment({ meta, orderNumber, productCodes }) {
      const type = Number(meta.ticketType)
      if (!CREDIT_TYPES.has(type) || typeof meta.trackingCode !== 'string') return
      const res = await post('/purchases/deliver', type, {
        deliveryDate: Date.now(),
        invoiceNumber: String(orderNumber),
        trackingCode: meta.trackingCode,
        products: productCodes,
      })
      if (!succeeded(res)) throw new PaymentGatewayError(`DigiPay delivery report rejected (${errorOf(res)})`)
    },
  }
}
