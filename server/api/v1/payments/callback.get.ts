import { handleLegacyPaymentCallback } from '~~/server/services/order'

/**
 * Callback address used before each gateway got its own (/callback/<gateway>). Kept so payments
 * started before an upgrade still complete. Always ends with a redirect to the result page.
 */
export default defineEventHandler(async (event) => {
  let orderId: string | null = null
  try {
    orderId = await handleLegacyPaymentCallback(getQuery(event))
  } catch (error) {
    console.error('[payment] callback failed', error)
  }
  return sendRedirect(event, orderId ? `/payment/result?order=${orderId}` : '/payment/result?status=unknown', 303)
})
