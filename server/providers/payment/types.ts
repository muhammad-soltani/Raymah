/**
 * Payment gateway abstraction. Orders and checkout depend only on this interface;
 * adding a gateway means implementing it and registering it in ./index.ts.
 */
export interface PaymentGateway {
  readonly name: string

  /** Registers a payment with the gateway and returns where to send the customer. */
  createPayment(input: CreatePaymentInput): Promise<{
    /** The gateway's id for this payment; the callback is matched on it. */
    authority: string
    redirectUrl: string
    /** Gateway-specific values needed later (e.g. SnappPay's payment token). Stored on the payment. */
    meta?: Record<string, unknown>
  }>

  /**
   * Reads the gateway's callback (query string or posted form) into a normalized form.
   * Never trusted on its own.
   */
  parseCallback(params: Record<string, unknown>): { authority: string | null, cancelled: boolean }

  /**
   * Server-to-server verification — the only source of truth for success.
   * `amount` must be the amount we stored, not anything from the callback.
   */
  verifyPayment(input: { authority: string, amount: number, meta: Record<string, unknown>, callback: Record<string, unknown> }): Promise<VerifyResult>

  /** Optional: tells the gateway an unfinished payment is abandoned (e.g. SnappPay "revert"). Best effort. */
  abandonPayment?(input: { authority: string, meta: Record<string, unknown> }): Promise<void>

  /** Optional: whether this gateway can take a payment of this amount (e.g. the customer's credit limit). */
  checkEligibility?(amount: number): Promise<{ eligible: boolean, title?: string, description?: string }>

  /** Optional: reports that the goods were shipped (credit/BNPL products start collecting instalments then). */
  reportShipment?(input: { authority: string, refId: string | null, meta: Record<string, unknown>, orderNumber: number, productCodes: string[] }): Promise<void>
}

export interface CreatePaymentInput {
  /** Our payment id; unique, used where the gateway needs our own transaction id. */
  paymentId: string
  amount: number // Rial
  description: string
  /** Shown as the brand of each item where a gateway asks for one. */
  storeName: string
  callbackUrl: string
  mobile?: string
  orderNumber: number
  shipping: number
  /** Discount-code reduction on the items; amount = item totals − discount + shipping. */
  discount: number
  items: PaymentLineItem[]
}

export interface PaymentLineItem {
  id: number
  name: string
  /** SKU, or the product id when there is none. */
  code: string
  quantity: number
  unitPrice: number
  lineTotal: number
  categoryId: string | null
  categoryName: string | null
}

export type VerifyResult =
  | { success: true, refId: string, cardPan: string | null, raw: unknown, meta?: Record<string, unknown> }
  | { success: false, message: string, raw: unknown }

export class PaymentGatewayError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'PaymentGatewayError'
  }
}

/** First string value of a query/form field (forms may repeat a key). */
export function field(params: Record<string, unknown>, key: string): string | null {
  const value = params[key]
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : null
  if (typeof value === 'number') return String(value)
  return typeof value === 'string' && value ? value : null
}

/**
 * Caches an OAuth access token until shortly before it expires. Concurrent callers share one
 * request, so a burst of checkouts does not log in many times.
 */
export function tokenCache(fetchToken: () => Promise<{ token: string, expiresIn: number }>) {
  let cached: { token: string, expiresAt: number } | undefined
  let inflight: Promise<string> | undefined
  return {
    async get(): Promise<string> {
      if (cached && cached.expiresAt > Date.now()) return cached.token
      inflight ??= fetchToken()
        .then(({ token, expiresIn }) => {
          cached = { token, expiresAt: Date.now() + Math.max(expiresIn - 60, 30) * 1000 }
          return token
        })
        .finally(() => {
          inflight = undefined
        })
      return inflight
    },
    clear() {
      cached = undefined
    },
  }
}
