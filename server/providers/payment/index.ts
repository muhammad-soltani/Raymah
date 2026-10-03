import { createFakeGateway } from './fake'
import type { PaymentGateway } from './types'
import { createZarinpalGateway } from './zarinpal'

export interface PaymentConfig {
  paymentProvider: string
  allowFakePayments?: boolean | string
  zarinpalMerchantId: string
  zarinpalSandbox: boolean | string
  public: { appUrl: string }
}

/** Picks the gateway from config. Add new gateways here. */
export function createPaymentGateway(config: PaymentConfig): PaymentGateway {
  switch (config.paymentProvider) {
    case 'zarinpal':
      return createZarinpalGateway({
        merchantId: config.zarinpalMerchantId,
        sandbox: config.zarinpalSandbox === true || config.zarinpalSandbox === 'true',
      })
    case 'fake':
      // The fake gateway lets anyone "pay" with a button. Never on a real (HTTPS) site
      // unless explicitly allowed, e.g. for a staging copy.
      if (config.public.appUrl.startsWith('https://') && !(config.allowFakePayments === true || config.allowFakePayments === 'true')) {
        throw new Error('NUXT_PAYMENT_PROVIDER=fake is not allowed on an https:// site. Configure Zarinpal (or set NUXT_ALLOW_FAKE_PAYMENTS=true for staging).')
      }
      return createFakeGateway(config.public.appUrl)
    default:
      throw new Error(`Unknown payment provider: ${config.paymentProvider}`)
  }
}

export type { PaymentGateway, VerifyResult } from './types'
export { PaymentGatewayError } from './types'
export type { FakeGateway } from './fake'
