import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cardReceiptSchema } from '../shared/schemas/commerce'
import { formatCardNumber, isValidCardNumber, isValidSheba } from '../shared/utils/bank'
import { createPaymentGateways } from '../server/providers/payment'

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
  const names = (config: Parameters<typeof createPaymentGateways>[0]) => [...createPaymentGateways(config).keys()]

  it('refuses the fake gateway on an https site', () => {
    expect(() => createPaymentGateways({ ...base, paymentProvider: 'fake', public: { appUrl: 'https://raymah.ir' } })).toThrow(/not allowed/)
  })
  it('allows it locally or when explicitly enabled for staging', () => {
    expect(names({ ...base, paymentProvider: 'fake', public: { appUrl: 'http://localhost:8200' } })).toEqual(['fake'])
    expect(names({ ...base, paymentProvider: 'fake', allowFakePayments: 'true', public: { appUrl: 'https://staging.raymah.ir' } })).toEqual(['fake'])
  })
  it('requires a Zarinpal merchant id when Zarinpal is named', () => {
    expect(() => createPaymentGateways({ ...base, paymentProvider: 'zarinpal', public: { appUrl: 'https://raymah.ir' } })).toThrow(/merchant id/)
  })
  it('enables each real gateway by its credentials', () => {
    const config = {
      ...base,
      paymentProvider: '',
      zarinpalMerchantId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      snapppayBaseUrl: 'https://snapp.example', snapppayUsername: 'u', snapppayPassword: 'p', snapppayClientId: 'c', snapppayClientSecret: 's',
      torobpayUsername: 'u', torobpayPassword: 'p', torobpayClientId: 'c', torobpayClientSecret: 's',
      digipayUsername: 'u', digipayPassword: 'p', digipayClientId: 'c', digipayClientSecret: 's',
      public: { appUrl: 'https://raymah.ir' },
    }
    expect(names(config)).toEqual(['zarinpal', 'snapppay', 'torobpay', 'digipay'])
    expect(names({ ...base, paymentProvider: '', public: { appUrl: 'https://raymah.ir' } })).toEqual([])
  })
  it('stops startup when a gateway is half configured, naming what is missing', () => {
    const half = { ...base, paymentProvider: '', public: { appUrl: 'https://raymah.ir' } }
    expect(() => createPaymentGateways({ ...half, snapppayUsername: 'u', snapppayPassword: 'p' })).toThrow(/SnappPay is missing: baseUrl, clientId, clientSecret/)
    expect(() => createPaymentGateways({ ...half, digipayClientId: 'c' })).toThrow(/DigiPay is missing: username, password, clientSecret/)
  })
})

describe('gateway callbacks and CSRF', () => {
  it('only the gateway callback path is exempt from the same-origin check', () => {
    const csrf = readFileSync('server/middleware/csrf.ts', 'utf8')
    expect(csrf).toContain("const GATEWAY_CALLBACK = '/api/v1/payments/callback/'")
  })
})

describe('bank details', () => {
  it('validates card numbers with the Luhn checksum', () => {
    expect(isValidCardNumber('6037997512345670')).toBe(true)
    expect(isValidCardNumber('۶۰۳۷-۹۹۷۵-۱۲۳۴-۵۶۷۰')).toBe(true)
    expect(isValidCardNumber('6037997512345671')).toBe(false)
    expect(isValidCardNumber('603799751234567')).toBe(false)
    expect(formatCardNumber('6037997512345670')).toBe('6037 9975 1234 5670')
  })
  it('validates Sheba numbers with the IBAN checksum', () => {
    expect(isValidSheba('IR820540102680020817909002')).toBe(true)
    expect(isValidSheba('ir82 0540 1026 8002 0817 9090 02')).toBe(true)
    expect(isValidSheba('IR820540102680020817909003')).toBe(false)
    expect(isValidSheba('IR82054010268002081790900')).toBe(false)
  })
  it('normalizes Persian digits in the transfer form', () => {
    const parsed = cardReceiptSchema.parse({ referenceNumber: '۱۲۳ ۴۵۶', cardLast4: '۴۳۲۱', paidAt: 'امروز ساعت ۱۰' })
    expect(parsed).toMatchObject({ referenceNumber: '123456', cardLast4: '4321', note: null })
    expect(() => cardReceiptSchema.parse({ referenceNumber: 'abc', cardLast4: '12', paidAt: 'x' })).toThrow()
  })
})
