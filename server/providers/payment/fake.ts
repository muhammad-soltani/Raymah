import { randomUUID } from 'node:crypto'
import type { PaymentGateway } from './types'

/**
 * Development/test gateway. The "bank page" is /payment/fake-gateway in this app; its
 * buttons record the outcome here (server-side), and verifyPayment reads it — mirroring
 * how a real gateway is the source of truth rather than the callback URL.
 */
export interface FakeGateway extends PaymentGateway {
  complete(authority: string, success: boolean): boolean
}

export function createFakeGateway(appUrl: string): FakeGateway {
  const payments = new Map<string, { amount: number, outcome: 'pending' | 'paid' | 'failed', verified: boolean }>()

  return {
    name: 'fake',

    async createPayment({ amount }) {
      const authority = `FAKE-${randomUUID()}`
      payments.set(authority, { amount, outcome: 'pending', verified: false })
      return { authority, redirectUrl: `${appUrl}/payment/fake-gateway?authority=${encodeURIComponent(authority)}&amount=${amount}` }
    },

    complete(authority, success) {
      const payment = payments.get(authority)
      if (!payment || payment.outcome !== 'pending') return false
      payment.outcome = success ? 'paid' : 'failed'
      return true
    },

    parseCallback(query) {
      const authority = typeof query.Authority === 'string' ? query.Authority : null
      return { authority, cancelled: query.Status !== 'OK' }
    },

    async verifyPayment({ authority, amount }) {
      const payment = payments.get(authority)
      if (!payment || payment.outcome !== 'paid') return { success: false, message: 'not paid', raw: { authority } }
      if (payment.amount !== amount) return { success: false, message: 'amount mismatch', raw: { authority } }
      payment.verified = true
      return { success: true, refId: `${Math.floor(Math.random() * 1e10)}`, cardPan: '6037****1234', raw: { authority } }
    },
  }
}
