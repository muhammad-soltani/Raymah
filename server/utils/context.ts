import { createPaymentGateway, type PaymentGateway } from '../providers/payment'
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
  payment: PaymentGateway
  /** Public base URL, e.g. https://raymah.ir (used for payment callbacks). */
  appUrl: string
  authSecret: string
  /** Cookies get the Secure flag when the app is served over HTTPS. */
  secureCookies: boolean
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
      payment: createPaymentGateway(config),
      appUrl: config.public.appUrl,
      authSecret: config.authSecret,
      secureCookies: config.public.appUrl.startsWith('https://'),
    }
  }
  return context
}

export function setAppContext(value: AppContext | undefined) {
  context = value
}
