import { handlePaymentCallback } from '~~/server/services/order'

/**
 * The gateway sends the customer back here. Verification happens server-side; the query
 * string is only used to find the payment. Always ends with a redirect to the result page.
 */
export default defineEventHandler(async (event) => {
  let orderId: string | null = null
  try {
    orderId = await handlePaymentCallback(getQuery(event))
  } catch (error) {
    console.error('[payment] callback failed', error)
  }
  return sendRedirect(event, orderId ? `/payment/result?order=${orderId}` : '/payment/result?status=unknown', 303)
})
