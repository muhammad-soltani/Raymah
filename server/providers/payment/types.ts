/**
 * Payment gateway abstraction. Orders and checkout depend only on this interface;
 * adding a gateway means implementing it and registering it in ./index.ts.
 */
export interface PaymentGateway {
  readonly name: string

  /** Registers a payment with the gateway and returns where to send the customer. */
  createPayment(input: {
    amount: number // Rial
    description: string
    callbackUrl: string
    mobile?: string
    orderNumber: number
  }): Promise<{ authority: string, redirectUrl: string }>

  /** Reads the gateway's callback query into a normalized form. Never trusted on its own. */
  parseCallback(query: Record<string, unknown>): { authority: string | null, cancelled: boolean }

  /**
   * Server-to-server verification — the only source of truth for success.
   * `amount` must be the amount we stored, not anything from the callback.
   */
  verifyPayment(input: { authority: string, amount: number }): Promise<VerifyResult>
}

export type VerifyResult =
  | { success: true, refId: string, cardPan: string | null, raw: unknown }
  | { success: false, message: string, raw: unknown }

export class PaymentGatewayError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'PaymentGatewayError'
  }
}
