const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Payment gateways (SnappPay, DigiPay) POST the customer back from their own domain. The callback
 * reads no session and acts only on what the gateway confirms server-to-server, so it is exempt.
 */
const GATEWAY_CALLBACK = '/api/v1/payments/callback/'

/**
 * CSRF protection for cookie-authenticated API calls: state-changing requests must
 * come from our own origin. SameSite=Lax cookies are the first line; this is the second.
 */
export default defineEventHandler((event) => {
  if (SAFE_METHODS.has(event.method) || !event.path.startsWith('/api/') || event.path.startsWith(GATEWAY_CALLBACK)) return

  const origin = getRequestHeader(event, 'origin')
  if (origin) {
    const { trustProxy } = useRuntimeConfig(event)
    const host = (trustProxy && getRequestHeader(event, 'x-forwarded-host')) || getRequestHeader(event, 'host')
    let originHost: string | undefined
    try {
      originHost = new URL(origin).host
    } catch {
      // fall through to rejection
    }
    if (originHost && originHost === host) return
  } else if (getRequestHeader(event, 'sec-fetch-site') !== 'cross-site') {
    // No Origin header: allow non-browser clients and same-site browser requests.
    return
  }

  setResponseStatus(event, 403)
  return { error: { code: 'FORBIDDEN', message: 'درخواست نامعتبر است.' } }
})
