import { field, PaymentGatewayError, tokenCache, type PaymentGateway } from './types'

interface SnappPayOptions {
  /** Merchant-specific API address given by SnappPay (staging and production differ). */
  baseUrl: string
  username: string
  password: string
  clientId: string
  clientSecret: string
}

type SnappPayResponse<T> =
  | { successful: true, response: T }
  | { successful: false, errorData?: { errorCode?: number, message?: string } }

/**
 * SnappPay installment purchase ("Online Merchant Purchase" REST API v1.7).
 * Flow: token → customer pays on SnappPay → form POST to our callback → verify → settle.
 * A verified payment that is not settled is reverted, so money is never held without an order.
 */
export function createSnappPayGateway(options: SnappPayOptions): PaymentGateway {
  const missing = (['baseUrl', 'username', 'password', 'clientId', 'clientSecret'] as const).filter(k => !options[k])
  if (missing.length) throw new PaymentGatewayError(`SnappPay is missing: ${missing.join(', ')}`)
  const base = options.baseUrl.replace(/\/+$/, '')

  const token = tokenCache(async () => {
    try {
      const res = await $fetch<{ access_token?: string, expires_in?: number }>(`${base}/api/online/v1/oauth/token`, {
        method: 'POST',
        headers: { Authorization: `Basic ${Buffer.from(`${options.clientId}:${options.clientSecret}`).toString('base64')}` },
        body: new URLSearchParams({ grant_type: 'password', scope: 'online-merchant', username: options.username, password: options.password }),
        timeout: 15_000,
      })
      if (!res.access_token) throw new Error('no access_token in response')
      return { token: res.access_token, expiresIn: res.expires_in ?? 3600 }
    } catch (error) {
      throw new PaymentGatewayError('SnappPay login failed (check NUXT_SNAPPPAY_* credentials and that the server IP is whitelisted)', { cause: error })
    }
  })

  async function call<T>(method: 'GET' | 'POST', path: string, body?: Record<string, unknown>, query?: Record<string, unknown>) {
    const send = async () => $fetch<SnappPayResponse<T>>(`${base}${path}`, {
      method,
      body,
      query,
      headers: { Authorization: `Bearer ${await token.get()}` },
      timeout: 15_000,
      // Errors come back as 4xx with a JSON body; read it instead of throwing.
      ignoreResponseError: true,
    })
    try {
      let res = await send()
      // 1003 = invalid/expired token: log in again once.
      if (!res.successful && res.errorData?.errorCode === 1003) {
        token.clear()
        res = await send()
      }
      return res
    } catch (error) {
      if (error instanceof PaymentGatewayError) throw error
      throw new PaymentGatewayError(`SnappPay request failed (${path})`, { cause: error })
    }
  }

  const errorOf = (res: SnappPayResponse<unknown>) =>
    res.successful ? '' : `${res.errorData?.errorCode ?? '?'}: ${res.errorData?.message ?? 'unknown error'}`

  const paymentToken = (meta: Record<string, unknown>) => {
    if (typeof meta.paymentToken !== 'string') throw new PaymentGatewayError('SnappPay payment token missing')
    return meta.paymentToken
  }

  async function revert(token: string) {
    const res = await call('POST', '/api/online/payment/v1/revert', { paymentToken: token })
    if (!res.successful) console.error(`[payment:snapppay] revert failed (${errorOf(res)})`)
  }

  return {
    name: 'snapppay',

    async checkEligibility(amount) {
      const res = await call<{ eligible: boolean, title_message?: string, description?: string }>(
        'GET', '/api/online/offer/v1/eligible', undefined, { amount },
      )
      if (!res.successful) return { eligible: false }
      return { eligible: res.response.eligible, title: res.response.title_message, description: res.response.description }
    },

    async createPayment({ paymentId, amount, callbackUrl, mobile, orderNumber, shipping, items }) {
      const res = await call<{ paymentToken: string, paymentPageUrl: string }>('POST', '/api/online/payment/v1/token', {
        amount,
        discountAmount: 0,
        externalSourceAmount: 0,
        ...(mobile ? { mobile: `+98${mobile.slice(1)}` } : {}),
        paymentMethodTypeDto: 'INSTALLMENT',
        returnURL: callbackUrl,
        transactionId: paymentId,
        cartList: [{
          cartId: orderNumber,
          cartItems: items.map(i => ({ id: i.id, name: i.name, count: i.quantity, amount: i.unitPrice, category: i.categoryName ?? 'سایر' })),
          isShipmentIncluded: true,
          isTaxIncluded: true,
          shippingAmount: shipping,
          taxAmount: 0,
          totalAmount: amount,
        }],
      })
      if (!res.successful) throw new PaymentGatewayError(`SnappPay token request rejected (${errorOf(res)})`)
      return {
        authority: paymentId,
        redirectUrl: res.response.paymentPageUrl,
        meta: { paymentToken: res.response.paymentToken },
      }
    },

    // SnappPay posts a form: transactionId, state (OK | FAILED), amount.
    parseCallback(params) {
      return { authority: field(params, 'transactionId'), cancelled: field(params, 'state') !== 'OK' }
    },

    async verifyPayment({ amount, meta, callback }) {
      const token = paymentToken(meta)
      const reported = Number(field(callback, 'amount'))
      if (Number.isFinite(reported) && reported > 0 && reported !== amount) {
        await revert(token)
        return { success: false, message: `amount mismatch (callback ${reported})`, raw: { callback } }
      }

      const verified = await call<{ transactionId: string }>('POST', '/api/online/payment/v1/verify', { paymentToken: token })
      if (!verified.successful) return { success: false, message: `verify: ${errorOf(verified)}`, raw: verified }

      const settled = await call<{ transactionId: string }>('POST', '/api/online/payment/v1/settle', { paymentToken: token })
      if (!settled.successful) {
        // Verified but not settled: give the customer's credit back rather than keep an unsettled purchase.
        await revert(token)
        return { success: false, message: `settle: ${errorOf(settled)}`, raw: settled }
      }
      return { success: true, refId: settled.response.transactionId || verified.response.transactionId, cardPan: null, raw: { verified, settled } }
    },

    async abandonPayment({ meta }) {
      if (typeof meta.paymentToken === 'string') await revert(meta.paymentToken)
    },
  }
}
