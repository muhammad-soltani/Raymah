import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { $fetch as ofetch } from 'ofetch'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createDigipayGateway } from '../server/providers/payment/digipay'
import { createSnappPayGateway, createTorobPayGateway } from '../server/providers/payment/installment'
import type { CreatePaymentInput } from '../server/providers/payment/types'
import { createMelipayamakSms } from '../server/providers/sms/melipayamak'

/**
 * The real APIs need merchant accounts, so these tests run each provider against a local server
 * that checks requests follow the providers' documented formats and replays their answers.
 */
interface Recorded { method: string, path: string, query: URLSearchParams, headers: IncomingMessage['headers'], body: string }
type Reply = { status?: number, json: unknown }

let server: Server
let base = ''
let requests: Recorded[] = []
let routes: Record<string, (r: Recorded) => Reply> = {}

beforeAll(async () => {
  ;(globalThis as Record<string, unknown>).$fetch = ofetch
  server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const url = new URL(req.url!, 'http://x')
    const rec: Recorded = { method: req.method!, path: url.pathname, query: url.searchParams, headers: req.headers, body }
    requests.push(rec)
    const handler = routes[`${req.method} ${url.pathname}`]
    const reply = handler ? handler(rec) : { status: 404, json: { error: 'no route' } }
    res.writeHead(reply.status ?? 200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(reply.json))
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => new Promise<void>(r => server.close(() => r())))
beforeEach(() => {
  requests = []
  routes = {}
})

const json = (r: Recorded) => JSON.parse(r.body) as Record<string, unknown>
const form = (r: Recorded) => Object.fromEntries(new URLSearchParams(r.body))
const basic = (id: string, secret: string) => `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`
const calls = () => requests.map(r => `${r.method} ${r.path}`)

const INPUT: CreatePaymentInput = {
  paymentId: '11111111-2222-3333-4444-555555555555',
  amount: 2_800_000,
  description: 'سفارش ۱۰۰۰۰۱',
  storeName: 'رایماه',
  callbackUrl: 'https://raymah.ir/api/v1/payments/callback/x',
  mobile: '09121234567',
  orderNumber: 100001,
  shipping: 800_000,
  discount: 0,
  items: [{ id: 7, name: 'کیف', code: 'BAG-1', quantity: 2, unitPrice: 1_000_000, lineTotal: 2_000_000, categoryId: '3', categoryName: 'کیف' }],
}

describe('SnappPay', () => {
  const gateway = () => createSnappPayGateway({ baseUrl: `${base}/`, username: 'user', password: 'pass', clientId: 'cid', clientSecret: 'secret' })
  const ok = (response: unknown): Reply => ({ json: { successful: true, response } })

  function happyRoutes() {
    routes['POST /api/online/v1/oauth/token'] = () => ({ json: { access_token: 'JWT1', token_type: 'bearer', expires_in: 3600 } })
    routes['POST /api/online/payment/v1/token'] = () => ok({ paymentToken: 'PT-1', paymentPageUrl: 'https://snapppay.example/pay/PT-1' })
    routes['POST /api/online/payment/v1/verify'] = () => ok({ transactionId: INPUT.paymentId })
    routes['POST /api/online/payment/v1/settle'] = () => ok({ transactionId: INPUT.paymentId })
    routes['POST /api/online/payment/v1/revert'] = () => ok({ transactionId: INPUT.paymentId })
    routes['GET /api/online/offer/v1/eligible'] = () => ok({ eligible: true, title_message: 'پرداخت در ۴ قسط', description: '' })
  }

  it('logs in with the password grant and sends the documented payment-token request', async () => {
    happyRoutes()
    const gw = gateway()
    const created = await gw.createPayment(INPUT)
    expect(created).toEqual({ authority: INPUT.paymentId, redirectUrl: 'https://snapppay.example/pay/PT-1', meta: { paymentToken: 'PT-1' } })

    const [login, token] = requests
    expect(login!.headers.authorization).toBe(basic('cid', 'secret'))
    expect(form(login!)).toEqual({ grant_type: 'password', scope: 'online-merchant', username: 'user', password: 'pass' })
    expect(token!.headers.authorization).toBe('Bearer JWT1')
    expect(json(token!)).toEqual({
      amount: 2_800_000, discountAmount: 0, externalSourceAmount: 0, mobile: '+989121234567',
      paymentMethodTypeDto: 'INSTALLMENT', returnURL: INPUT.callbackUrl, transactionId: INPUT.paymentId,
      cartList: [{
        cartId: 100001,
        cartItems: [{ id: 7, name: 'کیف', count: 2, amount: 1_000_000, category: 'کیف' }],
        isShipmentIncluded: true, isTaxIncluded: true, shippingAmount: 800_000, taxAmount: 0, totalAmount: 2_800_000,
      }],
    })
  })

  it('reads the posted callback, then verifies and settles', async () => {
    happyRoutes()
    const gw = gateway()
    expect(gw.parseCallback({ transactionId: INPUT.paymentId, state: 'OK', amount: '2800000' })).toEqual({ authority: INPUT.paymentId, cancelled: false })
    expect(gw.parseCallback({ transactionId: INPUT.paymentId, state: 'FAILED' }).cancelled).toBe(true)

    const result = await gw.verifyPayment({ authority: INPUT.paymentId, amount: 2_800_000, meta: { paymentToken: 'PT-1' }, callback: { amount: '2800000' } })
    expect(result.success).toBe(true)
    expect(calls()).toEqual(['POST /api/online/v1/oauth/token', 'POST /api/online/payment/v1/verify', 'POST /api/online/payment/v1/settle'])
    expect(json(requests[1]!)).toEqual({ paymentToken: 'PT-1' })
  })

  it('reverts when settling fails or the callback amount differs', async () => {
    happyRoutes()
    routes['POST /api/online/payment/v1/settle'] = () => ({ status: 400, json: { successful: false, errorData: { errorCode: 1011, message: 'Invalid transaction status' } } })
    const gw = gateway()
    const failed = await gw.verifyPayment({ authority: INPUT.paymentId, amount: 2_800_000, meta: { paymentToken: 'PT-1' }, callback: {} })
    expect(failed).toMatchObject({ success: false, message: expect.stringContaining('1011') })
    expect(calls().at(-1)).toBe('POST /api/online/payment/v1/revert')

    requests = []
    const mismatch = await gw.verifyPayment({ authority: INPUT.paymentId, amount: 2_800_000, meta: { paymentToken: 'PT-1' }, callback: { amount: '100' } })
    expect(mismatch.success).toBe(false)
    expect(calls()).toEqual(['POST /api/online/payment/v1/revert'])
  })

  it('logs in again once when the token is rejected (1003)', async () => {
    happyRoutes()
    let first = true
    routes['POST /api/online/payment/v1/verify'] = () => {
      if (first) {
        first = false
        return { status: 401, json: { successful: false, errorData: { errorCode: 1003, message: 'Invalid token' } } }
      }
      return ok({ transactionId: INPUT.paymentId })
    }
    const result = await gateway().verifyPayment({ authority: INPUT.paymentId, amount: 2_800_000, meta: { paymentToken: 'PT-1' }, callback: {} })
    expect(result.success).toBe(true)
    expect(calls().filter(c => c.endsWith('/oauth/token'))).toHaveLength(2)
  })

  it('checks eligibility for the amount in Rial', async () => {
    happyRoutes()
    expect(await gateway().checkEligibility!(2_800_000)).toEqual({ eligible: true, title: 'پرداخت در ۴ قسط', description: '' })
    expect(requests.at(-1)!.query.get('amount')).toBe('2800000')
  })
})

describe('TorobPay', () => {
  const gateway = (baseUrl = base) => createTorobPayGateway({ baseUrl, username: 'tu', password: 'tp', clientId: 'tc', clientSecret: 'ts' })
  const ok = (response: unknown): Reply => ({ json: { successful: true, response } })

  it('falls back to the default TorobPay address', () => {
    expect(() => gateway('')).not.toThrow()
  })

  it('shares the instalment API: login, token with transactionId in the return URL, verify and settle', async () => {
    routes['POST /api/online/v1/oauth/token'] = () => ({ json: { access_token: 'TJ', expires_in: 3600 } })
    routes['POST /api/online/payment/v1/token'] = () => ok({ paymentToken: 'TPT', paymentPageUrl: 'https://cpg.torobpay.com/pay/TPT' })
    routes['POST /api/online/payment/v1/verify'] = () => ok({ transactionId: INPUT.paymentId })
    routes['POST /api/online/payment/v1/settle'] = () => ok({ transactionId: INPUT.paymentId })
    const gw = gateway()
    expect(gw.name).toBe('torobpay')

    const created = await gw.createPayment({ ...INPUT, callbackUrl: 'https://raymah.ir/api/v1/payments/callback/torobpay' })
    expect(created).toEqual({ authority: INPUT.paymentId, redirectUrl: 'https://cpg.torobpay.com/pay/TPT', meta: { paymentToken: 'TPT' } })
    expect(form(requests[0]!)).toEqual({ grant_type: 'password', scope: 'online-merchant', username: 'tu', password: 'tp' })
    expect(requests[0]!.headers.authorization).toBe(basic('tc', 'ts'))
    expect(json(requests[1]!)).toMatchObject({
      amount: 2_800_000, paymentMethodTypeDto: 'INSTALLMENT', transactionId: INPUT.paymentId, mobile: '+989121234567',
      returnURL: `https://raymah.ir/api/v1/payments/callback/torobpay?transactionId=${INPUT.paymentId}`,
    })

    // TorobPay posts `state`; transactionId arrives in the query string, merged by the callback route.
    expect(gw.parseCallback({ transactionId: INPUT.paymentId, state: 'OK' })).toEqual({ authority: INPUT.paymentId, cancelled: false })
    expect(gw.parseCallback({ transactionId: INPUT.paymentId, state: 'FAILED' }).cancelled).toBe(true)
    const result = await gw.verifyPayment({ authority: INPUT.paymentId, amount: 2_800_000, meta: { paymentToken: 'TPT' }, callback: { state: 'OK' } })
    expect(result.success).toBe(true)
    expect(calls().slice(-2)).toEqual(['POST /api/online/payment/v1/verify', 'POST /api/online/payment/v1/settle'])
  })
})

describe('DigiPay', () => {
  const gateway = () => createDigipayGateway({ username: 'user', password: 'pass', clientId: 'cid', clientSecret: 'secret', sandbox: true, ticketType: 11, baseUrl: base })
  const result = (status = 0) => ({ result: { status, level: 'INFO', message: status ? 'error' : 'OK' } })

  function happyRoutes() {
    routes['POST /digipay/api/oauth/token'] = () => ({ json: { access_token: 'DT1', expires_in: 3600 } })
    routes['POST /digipay/api/tickets/business'] = () => ({ json: { ...result(), ticket: 'TK', redirectUrl: 'https://digipay.example/TK' } })
    routes['POST /digipay/api/purchases/verify'] = r => ({ json: { ...result(), trackingCode: json(r).trackingCode, providerId: json(r).providerId, amount: 2_800_000, rrn: '9876', maskedPan: '6037-99**-****-1234' } })
    routes['POST /digipay/api/purchases/deliver'] = () => ({ json: result() })
  }

  it('logs in with multipart form data and creates a type-11 ticket with the basket', async () => {
    happyRoutes()
    const created = await gateway().createPayment(INPUT)
    expect(created).toEqual({ authority: INPUT.paymentId, redirectUrl: 'https://digipay.example/TK', meta: { ticket: 'TK' } })

    const [login, ticket] = requests
    expect(login!.headers.authorization).toBe(basic('cid', 'secret'))
    expect(login!.headers['content-type']).toMatch(/^multipart\/form-data/)
    expect(login!.body).toContain('name="grant_type"\r\n\r\npassword')
    expect(ticket!.query.get('type')).toBe('11')
    expect(ticket!.headers).toMatchObject({ 'authorization': 'Bearer DT1', 'agent': 'WEB', 'digipay-version': '2022-02-02' })
    expect(json(ticket!)).toEqual({
      amount: 2_800_000, cellNumber: '09121234567', providerId: INPUT.paymentId, callbackUrl: INPUT.callbackUrl,
      basketDetailsDto: { basketId: '100001', items: [{ productCode: 'BAG-1', brand: 'رایماه', productType: 1, count: 2, categoryId: '3' }] },
    })
  })

  it('verifies with the product type reported in the callback and checks the amount', async () => {
    happyRoutes()
    const gw = gateway()
    const callback = { providerId: INPUT.paymentId, trackingCode: 'TRK-1', result: 'SUCCESS', type: '13', amount: '2800000' }
    expect(gw.parseCallback(callback)).toEqual({ authority: INPUT.paymentId, cancelled: false })
    expect(gw.parseCallback({ ...callback, result: 'FAILURE' }).cancelled).toBe(true)

    const verified = await gw.verifyPayment({ authority: INPUT.paymentId, amount: 2_800_000, meta: {}, callback })
    expect(verified).toMatchObject({ success: true, refId: 'TRK-1', cardPan: '6037-99**-****-1234', meta: { ticketType: 13, trackingCode: 'TRK-1' } })
    const verify = requests.at(-1)!
    expect(verify.query.get('type')).toBe('13')
    expect(json(verify)).toEqual({ trackingCode: 'TRK-1', providerId: INPUT.paymentId })

    const wrongAmount = await gw.verifyPayment({ authority: INPUT.paymentId, amount: 999, meta: {}, callback })
    expect(wrongAmount).toMatchObject({ success: false, message: expect.stringContaining('amount') })
  })

  it('reports delivery only for credit/BNPL purchases', async () => {
    happyRoutes()
    const gw = gateway()
    await gw.reportShipment!({ authority: INPUT.paymentId, refId: 'TRK-1', meta: { ticketType: 11, trackingCode: 'TRK-1' }, orderNumber: 100001, productCodes: ['BAG-1'] })
    expect(calls()).toEqual([])

    await gw.reportShipment!({ authority: INPUT.paymentId, refId: 'TRK-1', meta: { ticketType: 13, trackingCode: 'TRK-1' }, orderNumber: 100001, productCodes: ['BAG-1'] })
    const deliver = requests.at(-1)!
    expect(deliver.path).toBe('/digipay/api/purchases/deliver')
    expect(deliver.query.get('type')).toBe('13')
    expect(json(deliver)).toMatchObject({ invoiceNumber: '100001', trackingCode: 'TRK-1', products: ['BAG-1'] })
  })

  it('rejects a ticket the API refuses', async () => {
    happyRoutes()
    routes['POST /digipay/api/tickets/business'] = () => ({ status: 400, json: result(1054) })
    await expect(gateway().createPayment(INPUT)).rejects.toThrow(/1054/)
  })
})

describe('Melipayamak', () => {
  const KEY = 'abc123-api-key'
  const sms = () => createMelipayamakSms({ apiKey: KEY, patterns: { otp: '123456', order_shipped: '223344' }, baseUrl: base })
  const msg = (template: 'otp' | 'order_shipped' | 'order_paid', args: string[]) => ({ template, args, text: 'unused by patterns' })

  it('sends each message as its pattern code with the values, API key in the URL', async () => {
    routes[`POST /shared/${KEY}`] = () => ({ json: { recId: 4567891234567890, status: 'ارسال موفق بود' } })
    await sms().send('09121234567', msg('otp', ['48213']))
    await sms().send('09121234567', msg('order_shipped', ['100023', 'TRK-9']))
    expect(requests[0]!.headers['content-type']).toMatch(/application\/json/)
    expect(json(requests[0]!)).toEqual({ bodyId: 123456, to: '09121234567', args: ['48213'] })
    expect(json(requests[1]!)).toEqual({ bodyId: 223344, to: '09121234567', args: ['100023', 'TRK-9'] })
  })

  it('refuses a message whose pattern code is not set', async () => {
    await expect(sms().send('09121234567', msg('order_paid', ['100023']))).rejects.toThrow(/order_paid/)
    expect(requests).toHaveLength(0)
  })

  it('treats error codes and failed statuses as failures without leaking the key', async () => {
    routes[`POST /shared/${KEY}`] = () => ({ json: { recId: 11, status: 'متن حاوی کلمات فیلتر شده است' } })
    const rejected = await sms().send('09121234567', msg('otp', ['48213'])).catch((e: Error) => e)
    expect(rejected).toBeInstanceOf(Error)
    expect((rejected as Error).message).toContain('فیلتر')
    expect((rejected as Error).message).not.toContain(KEY)

    routes[`POST /shared/${KEY}`] = () => ({ status: 401, json: { recId: null, status: 'کلید نامعتبر است' } })
    const unauthorized = await sms().send('09121234567', msg('otp', ['48213'])).catch((e: Error) => e)
    expect((unauthorized as Error).message).toMatch(/HTTP 401/)
    expect((unauthorized as Error).message).not.toContain(KEY)
  })
})
