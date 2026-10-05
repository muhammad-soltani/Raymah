import { generateKeyPairSync, sign } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { eq } from 'drizzle-orm'
import { $fetch as ofetch } from 'ofetch'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { productInputSchema } from '../../shared/schemas/catalog'
import { attributes, attributeValues, productVariants } from '../../server/db/schema'
import { digikalaPrice, syncDigikala } from '../../server/services/digikala'
import { getAdminIntegrations, saveIntegrationSettings } from '../../server/services/integrations'
import { getAdminProduct, saveProduct } from '../../server/services/product'
import { authorizeTorobRequest, torobProducts, verifyTorobToken } from '../../server/services/torob'
import { AppError } from '../../server/utils/api'
import { setupTestDb, TEST_DATABASE_URL } from './setup'

type TestDb = Awaited<ReturnType<typeof setupTestDb>>
const SHOP = 'http://localhost:8200'

// A key pair standing in for Torob's: Torob signs with the private key, the shop has the public one.
const torobKeys = generateKeyPairSync('ed25519')
const PUBLIC_PEM = torobKeys.publicKey.export({ type: 'spki', format: 'pem' }).toString()
const RAW_PUBLIC = Buffer.from(torobKeys.publicKey.export({ format: 'jwk' }).x!, 'base64url').toString('base64')

function torobToken(claims: Record<string, unknown>, header: Record<string, unknown> = { alg: 'EdDSA', typ: 'JWT' }, key = torobKeys.privateKey) {
  const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
  const signingInput = `${enc(header)}.${enc(claims)}`
  return `${signingInput}.${sign(null, Buffer.from(signingInput), key).toString('base64url')}`
}
const now = () => Math.floor(Date.now() / 1000)
const validClaims = () => ({ aud: 'localhost:8200', iat: now(), nbf: now() - 5, exp: now() + 300 })

describe('Torob token verification', () => {
  it('accepts a token signed by Torob for this shop (PEM or raw key)', () => {
    expect(verifyTorobToken(torobToken(validClaims()), PUBLIC_PEM, SHOP)).toEqual({ ok: true })
    expect(verifyTorobToken(torobToken(validClaims()), RAW_PUBLIC, SHOP)).toEqual({ ok: true })
    // A one-line PEM with literal \n, as it often ends up in .env.
    expect(verifyTorobToken(torobToken(validClaims()), PUBLIC_PEM.replace(/\n/g, '\\n'), SHOP)).toEqual({ ok: true })
    // Audience given as a full URL, with www.
    expect(verifyTorobToken(torobToken({ ...validClaims(), aud: 'https://www.raymah.ir/' }), PUBLIC_PEM, 'https://raymah.ir').ok).toBe(true)
  })

  it('rejects other shops, expired, early, tampered, wrongly signed and non-EdDSA tokens', () => {
    expect(verifyTorobToken(torobToken({ ...validClaims(), aud: 'othershop.ir' }), PUBLIC_PEM, SHOP)).toEqual({ ok: false, reason: 'token is for another shop' })
    expect(verifyTorobToken(torobToken({ ...validClaims(), exp: now() - 120 }), PUBLIC_PEM, SHOP)).toEqual({ ok: false, reason: 'token expired' })
    expect(verifyTorobToken(torobToken({ ...validClaims(), nbf: now() + 600 }), PUBLIC_PEM, SHOP)).toEqual({ ok: false, reason: 'token not yet valid' })
    const [h, , s] = torobToken(validClaims()).split('.')
    const forged = `${h}.${Buffer.from(JSON.stringify({ ...validClaims(), aud: 'x' })).toString('base64url')}.${s}`
    expect(verifyTorobToken(forged, PUBLIC_PEM, SHOP)).toEqual({ ok: false, reason: 'bad signature' })
    const stranger = generateKeyPairSync('ed25519').privateKey
    expect(verifyTorobToken(torobToken(validClaims(), undefined, stranger), PUBLIC_PEM, SHOP).ok).toBe(false)
    expect(verifyTorobToken(torobToken(validClaims(), { alg: 'none' }), PUBLIC_PEM, SHOP).ok).toBe(false)
    expect(verifyTorobToken('not-a-token', PUBLIC_PEM, SHOP).ok).toBe(false)
  })
})

describe.skipIf(!TEST_DATABASE_URL)('marketplaces (integration)', () => {
  let t: TestDb

  beforeAll(async () => {
    ;(globalThis as Record<string, unknown>).$fetch = ofetch
    t = await setupTestDb()
  })
  beforeEach(async () => {
    await t.reset()
    t.integrations.torobPublicKey = ''
    t.integrations.digikalaApiToken = ''
    t.integrations.digikalaBaseUrl = undefined
  })
  afterAll(() => t.close())

  /** A bag in two colours (blue discounted, red sold out) and a plain wallet. */
  async function catalog() {
    const [color] = await t.db.insert(attributes).values({ name: 'رنگ', slug: 'color' }).returning()
    const [blue, red] = await t.db.insert(attributeValues).values([
      { attributeId: color!.id, value: 'آبی', slug: 'blue' },
      { attributeId: color!.id, value: 'قرمز', slug: 'red' },
    ]).returning()
    const bagId = await saveProduct(null, productInputSchema.parse({
      name: 'کیف دستی', slug: 'hand-bag', status: 'published', shortDescription: 'کیف پارچه‌ای',
      variants: [
        { sku: 'BAG-BLUE', price: 2_000_000, discountPrice: 1_500_000, stock: 4, attributeValueIds: [blue!.id] },
        { sku: 'BAG-RED', price: 2_000_000, stock: 0, attributeValueIds: [red!.id] },
      ],
    }))
    const walletId = await saveProduct(null, productInputSchema.parse({ name: 'کیف پول', slug: 'wallet', status: 'published', variants: [{ sku: 'WALLET', price: 900_000, stock: 2 }] }))
    await saveProduct(null, productInputSchema.parse({ name: 'پیش‌نویس', slug: 'draft-item', status: 'draft', variants: [{ sku: 'DRAFT', price: 900_000, stock: 9 }] }))
    const bag = await getAdminProduct(bagId)
    return { bag, walletId, blueId: bag.variants.find(v => v.sku === 'BAG-BLUE')!.id, redId: bag.variants.find(v => v.sku === 'BAG-RED')!.id }
  }

  const expectAppError = async (p: Promise<unknown>, code: AppError['code']) => {
    const e = await p.then(() => null, (err: unknown) => err)
    expect(e).toBeInstanceOf(AppError)
    expect((e as AppError).code).toBe(code)
  }

  describe('Torob', () => {
    it('is off (404) until switched on with a public key, then needs a valid token', async () => {
      await expectAppError(authorizeTorobRequest({ token: torobToken(validClaims()) }), 'NOT_FOUND')
      await saveIntegrationSettings({ torob: { enabled: true }, digikala: { enabled: false, syncPrice: true, syncStock: true, priceMarkupPercent: 0 } })
      await expectAppError(authorizeTorobRequest({ token: torobToken(validClaims()) }), 'NOT_FOUND') // no key yet
      t.integrations.torobPublicKey = PUBLIC_PEM
      await authorizeTorobRequest({ token: torobToken(validClaims()), version: '1' })
      await expectAppError(authorizeTorobRequest({}), 'UNAUTHORIZED')
      await expectAppError(authorizeTorobRequest({ token: torobToken({ ...validClaims(), aud: 'evil.ir' }) }), 'UNAUTHORIZED')
      expect((await getAdminIntegrations()).torob.lastError).toContain('another shop')
    })

    it('lists published variants with Toman prices, grouping and availability', async () => {
      const { bag, walletId, blueId, redId } = await catalog()
      const res = await torobProducts({ page: 1, sort: 'date_added_desc' })
      expect(res).toMatchObject({ api_version: 'torob_api_v3', current_page: 1, total: 3, max_pages: 1 })
      const blue = res.products.find(p => p.page_unique === blueId)!
      expect(blue).toMatchObject({
        product_group_id: bag.id,
        page_url: `${SHOP}/products/hand-bag?variant=${blueId}`,
        title: 'کیف دستی - آبی',
        current_price: 150_000,
        old_price: 200_000,
        availability: 'instock',
        short_desc: 'کیف پارچه‌ای',
        spec: { رنگ: 'آبی' },
      })
      expect(res.products.find(p => p.page_unique === redId)).toMatchObject({ availability: 'outofstock', current_price: 200_000 })
      expect(res.products.find(p => p.product_group_id === walletId)).not.toHaveProperty('old_price')
      // Drafts are not listed.
      expect(res.products.map(p => p.title)).not.toContain('پیش‌نویس')
    })

    it('looks up pages by unique id or URL, including ones no longer for sale', async () => {
      const { blueId, redId } = await catalog()
      const byUnique = await torobProducts({ page_uniques: [blueId, 'not-a-uuid'] })
      expect(byUnique.products.map(p => p.page_unique)).toEqual([blueId])

      const byUrl = await torobProducts({ page_urls: [`${SHOP}/products/hand-bag?variant=${redId}`, `${SHOP}/products/${encodeURIComponent('wallet')}`, 'https://elsewhere.ir/x'] })
      expect(byUrl.products.map(p => p.title).sort()).toEqual(['کیف دستی - قرمز', 'کیف پول'])

      await t.db.update(productVariants).set({ isActive: false }).where(eq(productVariants.id, blueId))
      expect((await torobProducts({ page_uniques: [blueId] })).products[0]!.availability).toBe('outofstock')
    })
  })

  describe('Digikala', () => {
    let server: Server
    let requests: { method: string, path: string, auth?: string, body: string }[] = []
    let remote: { id: number, supplier_code: string | null, title: string, price: { selling_price: number }, stock: { in_seller_warehouse: number } }[] = []

    beforeAll(async () => {
      server = createServer(async (req, res) => {
        let body = ''
        for await (const chunk of req) body += chunk
        const url = new URL(req.url!, 'http://x')
        requests.push({ method: req.method!, path: url.pathname + url.search, auth: req.headers.authorization, body })
        res.setHeader('content-type', 'application/json')
        if (req.headers.authorization !== 'dk-token') {
          res.statusCode = 401
          return res.end(JSON.stringify({ status: 'error', message: 'unauthorized' }))
        }
        if (req.method === 'GET' && url.pathname === '/variants/') {
          // Two pages of one variant each, then the rest, to exercise paging.
          const page = Number(url.searchParams.get('page'))
          const items = page === 1 ? remote.slice(0, 1) : page === 2 ? remote.slice(1) : []
          return res.end(JSON.stringify({ status: 'ok', data: { items, pager: { page, total_page: 2 } } }))
        }
        const put = /^\/variants\/(\d+)\/$/.exec(url.pathname)
        if (req.method === 'PUT' && put) {
          const v = remote.find(r => r.id === Number(put[1]))!
          const f = new URLSearchParams(body)
          if (f.has('price')) v.price.selling_price = Number(f.get('price'))
          if (f.has('seller_stock')) v.stock.in_seller_warehouse = Number(f.get('seller_stock'))
          return res.end(JSON.stringify({ status: 'ok', data: {} }))
        }
        res.statusCode = 404
        res.end(JSON.stringify({ status: 'error' }))
      })
      await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
    })
    afterAll(() => new Promise<void>(r => server.close(() => r())))
    beforeEach(() => {
      requests = []
      remote = [
        { id: 11, supplier_code: 'BAG-BLUE', title: 'کیف آبی', price: { selling_price: 1_500_000 }, stock: { in_seller_warehouse: 4 } },
        { id: 12, supplier_code: 'BAG-RED', title: 'کیف قرمز', price: { selling_price: 2_000_000 }, stock: { in_seller_warehouse: 3 } },
        { id: 13, supplier_code: 'OTHER', title: 'کالای دیگر', price: { selling_price: 1 }, stock: { in_seller_warehouse: 1 } },
      ]
    })
    const configure = (markup = 0) => {
      t.integrations.digikalaApiToken = 'dk-token'
      t.integrations.digikalaBaseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
      return saveIntegrationSettings({ torob: { enabled: false }, digikala: { enabled: true, syncPrice: true, syncStock: true, priceMarkupPercent: markup } })
    }

    it('rounds marked-up prices up to 100 Toman', () => {
      expect(digikalaPrice(1_500_000, 0)).toBe(1_500_000)
      expect(digikalaPrice(1_500_000, 10)).toBe(1_650_000)
      expect(digikalaPrice(1_234_567, 0)).toBe(1_235_000)
    })

    it('previews without sending, then pushes only what differs', async () => {
      await catalog()
      await configure()
      const preview = await syncDigikala({ dryRun: true })
      // Blue already matches; red is sold out here but has 3 on Digikala.
      expect(preview.changes).toEqual([{ sku: 'BAG-RED', digikalaVariantId: 12, title: 'کیف قرمز', stock: { from: 3, to: 0 } }])
      expect(preview).toMatchObject({ unchanged: 1, unmatched: ['WALLET'], withoutSku: 0, errors: [] })
      expect(requests.every(r => r.method === 'GET')).toBe(true)
      expect(requests.every(r => r.auth === 'dk-token')).toBe(true)
      expect(remote[1]!.stock.in_seller_warehouse).toBe(3)

      const pushed = await syncDigikala({ dryRun: false })
      expect(pushed.changes).toHaveLength(1)
      const put = requests.find(r => r.method === 'PUT')!
      expect(put.path).toBe('/variants/12/')
      expect(Object.fromEntries(new URLSearchParams(put.body))).toEqual({ seller_stock: '0' })
      expect(remote[1]!.stock.in_seller_warehouse).toBe(0)
      expect((await getAdminIntegrations()).digikala.lastSync).toMatchObject({ dryRun: false, unchanged: 1 })

      // Nothing left to change.
      expect((await syncDigikala({ dryRun: false })).changes).toEqual([])
    })

    it('applies the markup and reports a rejected token as an error', async () => {
      await catalog()
      await configure(10)
      const res = await syncDigikala({ dryRun: true })
      expect(res.changes.find(c => c.sku === 'BAG-BLUE')!.price).toEqual({ from: 1_500_000, to: 1_650_000 })

      t.integrations.digikalaApiToken = 'wrong'
      const failed = await syncDigikala({ dryRun: true })
      expect(failed.errors[0]).toMatch(/rejected the API token/)
    })

    it('needs the token before it can run', async () => {
      await expectAppError(syncDigikala({ dryRun: true }), 'VALIDATION_ERROR')
    })
  })
})
