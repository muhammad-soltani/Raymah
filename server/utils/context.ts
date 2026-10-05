import { createPaymentGateways, type PaymentGateway } from '../providers/payment'
import { createSmsProvider, type SmsProvider } from '../providers/sms'
import { createStorage, type StorageDriver } from '../providers/storage'
import { useDb, type Database } from './db'

/**
 * Dependencies used by services. Built lazily from runtime config in the app;
 * tests inject their own via setAppContext().
 */
export interface AppContext {
  db: Database
  sms: SmsProvider
  storage: StorageDriver
  /** Configured online gateways by name (zarinpal, snapppay, digipay, fake). */
  gateways: Map<string, PaymentGateway>
  /** Public base URL, e.g. https://raymah.ir (used for payment callbacks). */
  appUrl: string
  authSecret: string
  /** Secrets for marketplace integrations (empty = not configured). */
  integrations: { torobPublicKey: string, digikalaApiToken: string, /** Tests only. */ digikalaBaseUrl?: string }
}

let context: AppContext | undefined

export function useAppContext(): AppContext {
  if (!context) {
    const config = useRuntimeConfig()
    if (!config.authSecret || config.authSecret.length < 32) {
      throw new Error('NUXT_AUTH_SECRET must be set to a random string of at least 32 characters')
    }
    context = {
      db: useDb(),
      sms: createSmsProvider(config),
      storage: createStorage(config),
      gateways: createPaymentGateways(config),
      appUrl: config.public.appUrl,
      authSecret: config.authSecret,
      integrations: {
        torobPublicKey: String(config.torobPublicKey ?? '').trim(),
        digikalaApiToken: String(config.digikalaApiToken ?? '').trim(),
      },
    }
  }
  return context
}

export function setAppContext(value: AppContext | undefined) {
  context = value
}
