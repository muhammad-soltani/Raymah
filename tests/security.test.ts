import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createPaymentGateway } from '../server/providers/payment'

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : [path]
  })
}

/** Guards against adding an endpoint and forgetting the access check. */
describe('route access checks', () => {
  it('every admin API route checks a permission', () => {
    const missing = files('server/api/v1/admin').filter(f => !readFileSync(f, 'utf8').includes('requirePermission('))
    expect(missing).toEqual([])
  })

  it('every account, cart and order route requires login (except the guest cart preview)', () => {
    const dirs = ['server/api/v1/users', 'server/api/v1/cart', 'server/api/v1/orders']
    const missing = dirs.flatMap(files)
      .filter(f => !f.endsWith('preview.post.ts'))
      .filter(f => !/requireAuth\(|requirePermission\(/.test(readFileSync(f, 'utf8')))
    expect(missing).toEqual([])
  })
})

describe('payment gateway safety', () => {
  const base = { zarinpalMerchantId: '', zarinpalSandbox: true }
  it('refuses the fake gateway on an https site', () => {
    expect(() => createPaymentGateway({ ...base, paymentProvider: 'fake', public: { appUrl: 'https://raymah.ir' } })).toThrow(/not allowed/)
  })
  it('allows it locally or when explicitly enabled for staging', () => {
    expect(createPaymentGateway({ ...base, paymentProvider: 'fake', public: { appUrl: 'http://localhost:8200' } }).name).toBe('fake')
    expect(createPaymentGateway({ ...base, paymentProvider: 'fake', allowFakePayments: 'true', public: { appUrl: 'https://staging.raymah.ir' } }).name).toBe('fake')
  })
  it('requires a Zarinpal merchant id', () => {
    expect(() => createPaymentGateway({ ...base, paymentProvider: 'zarinpal', public: { appUrl: 'https://raymah.ir' } })).toThrow(/merchant id/)
  })
})
