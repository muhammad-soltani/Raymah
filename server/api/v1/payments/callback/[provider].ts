import { handlePaymentCallback } from '~~/server/services/order'

/**
 * The gateway sends the customer back here: Zarinpal with a GET query string, SnappPay and
 * DigiPay with a POSTed form. Verification happens server-side; these values are only used to
 * find the payment. Always ends with a redirect to the result page.
 */
export default defineEventHandler(async (event) => {
  if (event.method !== 'GET' && event.method !== 'POST') {
    setResponseStatus(event, 405)
    return null
  }
  let orderId: string | null = null
  try {
    const params: Record<string, unknown> = { ...getQuery(event) }
    if (event.method === 'POST') {
      const body = await readBody(event).catch(() => null)
      if (body && typeof body === 'object') Object.assign(params, body)
    }
    orderId = await handlePaymentCallback(getRouterParam(event, 'provider') ?? '', params)
  } catch (error) {
    console.error('[payment] callback failed', error)
  }
  return sendRedirect(event, orderId ? `/payment/result?order=${orderId}` : '/payment/result?status=unknown', 303)
})
