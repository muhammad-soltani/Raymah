import { createDigipayGateway } from './digipay'
import { createFakeGateway } from './fake'
import { createSnappPayGateway, createTorobPayGateway } from './installment'
import type { PaymentGateway } from './types'
import { createZarinpalGateway } from './zarinpal'

type Flag = boolean | string

export interface PaymentConfig {
  /** "fake" adds the development gateway; real gateways are enabled by their credentials. */
  paymentProvider: string
  allowFakePayments?: Flag
  zarinpalMerchantId: string
  zarinpalSandbox: Flag
  snapppayBaseUrl?: string
  snapppayUsername?: string
  snapppayPassword?: string
  snapppayClientId?: string
  snapppayClientSecret?: string
  torobpayBaseUrl?: string
  torobpayUsername?: string
  torobpayPassword?: string
  torobpayClientId?: string
  torobpayClientSecret?: string
  digipayUsername?: string
  digipayPassword?: string
  digipayClientId?: string
  digipayClientSecret?: string
  digipaySandbox?: Flag
  digipayTicketType?: number | string
  public: { appUrl: string }
}

const isTrue = (v: Flag | undefined) => v === true || v === 'true'
// Nuxt turns numeric-looking env values into numbers; credentials are always strings here.
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v))

/**
 * Builds every gateway that has credentials. A gateway with some but not all of its settings
 * is a configuration mistake and stops startup with the missing names. Whether a configured
 * gateway is offered to customers is decided by the admin (Payment methods page).
 */
export function createPaymentGateways(config: PaymentConfig): Map<string, PaymentGateway> {
  const gateways = new Map<string, PaymentGateway>()
  const add = (gateway: PaymentGateway) => gateways.set(gateway.name, gateway)

  if (str(config.zarinpalMerchantId) || config.paymentProvider === 'zarinpal') {
    add(createZarinpalGateway({ merchantId: str(config.zarinpalMerchantId), sandbox: isTrue(config.zarinpalSandbox) }))
  }

  const snapp = [config.snapppayBaseUrl, config.snapppayUsername, config.snapppayPassword, config.snapppayClientId, config.snapppayClientSecret].map(str)
  if (snapp.some(Boolean)) {
    add(createSnappPayGateway({ baseUrl: snapp[0]!, username: snapp[1]!, password: snapp[2]!, clientId: snapp[3]!, clientSecret: snapp[4]! }))
  }

  // TorobPay's address has a default, so it alone does not turn the gateway on.
  const torob = [config.torobpayUsername, config.torobpayPassword, config.torobpayClientId, config.torobpayClientSecret].map(str)
  if (torob.some(Boolean)) {
    add(createTorobPayGateway({ baseUrl: str(config.torobpayBaseUrl), username: torob[0]!, password: torob[1]!, clientId: torob[2]!, clientSecret: torob[3]! }))
  }

  const digi = [config.digipayUsername, config.digipayPassword, config.digipayClientId, config.digipayClientSecret].map(str)
  if (digi.some(Boolean)) {
    add(createDigipayGateway({
      username: digi[0]!, password: digi[1]!, clientId: digi[2]!, clientSecret: digi[3]!,
      sandbox: isTrue(config.digipaySandbox),
      ticketType: Number(config.digipayTicketType) || 11,
    }))
  }

  if (config.paymentProvider === 'fake') {
    // The fake gateway lets anyone "pay" with a button. Never on a real (HTTPS) site
    // unless explicitly allowed, e.g. for a staging copy.
    if (config.public.appUrl.startsWith('https://') && !isTrue(config.allowFakePayments)) {
      throw new Error('NUXT_PAYMENT_PROVIDER=fake is not allowed on an https:// site. Remove it (real gateways are enabled by their credentials), or set NUXT_ALLOW_FAKE_PAYMENTS=true for staging.')
    }
    add(createFakeGateway(config.public.appUrl))
  }

  return gateways
}

export type { CreatePaymentInput, PaymentGateway, PaymentLineItem, VerifyResult } from './types'
export { PaymentGatewayError } from './types'
export type { FakeGateway } from './fake'
