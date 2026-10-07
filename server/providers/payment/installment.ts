import { field, PaymentGatewayError, tokenCache, type PaymentGateway } from './types'

/**
 * SnappPay and TorobPay ("buy now, pay in instalments") expose the same "Online Merchant Purchase"
 * REST API: OAuth password grant → eligibility → payment token → customer pays on their page →
 * form POST back to us → verify → settle. This factory implements it once; each provider only
 * differs in name, address and a few request details.
 *
 * A verified payment that cannot be settled is reverted, so money is never held without an order.
 */
interface InstallmentOptions {
  /** Gateway name, also used in messages and the callback URL. */
  name: string
  label: string
  /** API address (SnappPay gives each merchant its own; TorobPay has a default). */
  baseUrl: string
  username: string
  password: string
  clientId: string
  clientSecret: string
  /** Also put transactionId in the return URL's query (TorobPay's own plugin does this). */
  transactionIdInReturnUrl?: boolean
}

type InstallmentResponse<T> =
  | { successful: true, response: T }
  | { successful: false, errorData?: { errorCode?: number | string, message?: string } }

export function createInstallmentGateway(options: InstallmentOptions): PaymentGateway {
  const missing = (['baseUrl', 'username', 'password', 'clientId', 'clientSecret'] as const).filter(k => !options[k])
  if (missing.length) throw new PaymentGatewayError(`${options.label} is missing: ${missing.join(', ')}`)
  const base = options.baseUrl.replace(/\/+$/, '')
  const envPrefix = `NUXT_${options.name.toUpperCase()}_*`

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
      throw new PaymentGatewayError(`${options.label} login failed (check ${envPrefix} credentials and that the server IP is whitelisted)`, { cause: error })
    }
  })

  async function call<T>(method: 'GET' | 'POST', path: string, body?: Record<string, unknown>, query?: Record<string, unknown>) {
    const send = async () => $fetch.raw<InstallmentResponse<T>>(`${base}${path}`, {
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
      // Expired or invalid token (HTTP 401 / error 1003): log in again once.
      if (res.status === 401 || (res._data && !res._data.successful && Number(res._data.errorData?.errorCode) === 1003)) {
        token.clear()
        res = await send()
      }
      return (res._data ?? { successful: false }) as InstallmentResponse<T>
    } catch (error) {
      if (error instanceof PaymentGatewayError) throw error
      throw new PaymentGatewayError(`${options.label} request failed (${path})`, { cause: error })
    }
  }

  const errorOf = (res: InstallmentResponse<unknown>) =>
    res.successful ? '' : `${res.errorData?.errorCode ?? '?'}: ${res.errorData?.message ?? 'unknown error'}`

  const paymentToken = (meta: Record<string, unknown>) => {
    if (typeof meta.paymentToken !== 'string') throw new PaymentGatewayError(`${options.label} payment token missing`)
    return meta.paymentToken
  }

  async function revert(token: string) {
    const res = await call('POST', '/api/online/payment/v1/revert', { paymentToken: token })
    if (!res.successful) console.error(`[payment:${options.name}] revert failed (${errorOf(res)})`)
  }

  return {
    name: options.name,

    async checkEligibility(amount) {
      const res = await call<{ eligible: boolean, title_message?: string, description?: string }>(
        'GET', '/api/online/offer/v1/eligible', undefined, { amount },
      )
      if (!res.successful) return { eligible: false }
      return { eligible: res.response.eligible, title: res.response.title_message, description: res.response.description }
    },

    async createPayment({ paymentId, amount, callbackUrl, mobile, orderNumber, shipping, discount, items }) {
      const returnURL = options.transactionIdInReturnUrl
        ? `${callbackUrl}${callbackUrl.includes('?') ? '&' : '?'}transactionId=${encodeURIComponent(paymentId)}`
        : callbackUrl
      const res = await call<{ paymentToken: string, paymentPageUrl: string }>('POST', '/api/online/payment/v1/token', {
        amount,
        discountAmount: discount,
        externalSourceAmount: 0,
        ...(mobile ? { mobile: `+98${mobile.slice(1)}` } : {}),
        paymentMethodTypeDto: 'INSTALLMENT',
        returnURL,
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
      if (!res.successful) throw new PaymentGatewayError(`${options.label} token request rejected (${errorOf(res)})`)
      return {
        authority: paymentId,
        redirectUrl: res.response.paymentPageUrl,
        meta: { paymentToken: res.response.paymentToken },
      }
    },

    // The provider posts a form: transactionId, state (OK | FAILED), amount.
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

interface ProviderCredentials {
  baseUrl: string
  username: string
  password: string
  clientId: string
  clientSecret: string
}

/** SnappPay — the base URL is merchant-specific and given by SnappPay. */
export const createSnappPayGateway = (c: ProviderCredentials) =>
  createInstallmentGateway({ ...c, name: 'snapppay', label: 'SnappPay' })

/** TorobPay — https://cpg.torobpay.com unless TorobPay gives you another address. */
export const TOROBPAY_DEFAULT_BASE_URL = 'https://cpg.torobpay.com'
export const createTorobPayGateway = (c: ProviderCredentials) =>
  createInstallmentGateway({ ...c, baseUrl: c.baseUrl || TOROBPAY_DEFAULT_BASE_URL, name: 'torobpay', label: 'TorobPay', transactionIdInReturnUrl: true })
