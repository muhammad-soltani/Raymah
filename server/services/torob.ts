import { createPublicKey, verify, type KeyObject } from 'node:crypto'
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { rialToToman } from '#shared/utils/format'
import { attributes, attributeValues, categories, media, productAttributeValues, productImages, products, productVariants, variantAttributeValues } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { getIntegrationSettings, recordIntegrationStatus, useIntegrationConfig } from './integrations'
import { toMediaAsset } from './media'

/**
 * Torob product API v3. Torob calls POST /torob_api/v3/products with a signed token and reads
 * this shop's products one page at a time (or looks up specific pages). Each active variant is
 * one Torob "page"; variants of a product share product_group_id. Prices are in Toman.
 */

export const TOROB_PAGE_SIZE = 100

export const torobRequestSchema = z.union([
  z.object({ page_uniques: z.array(z.string().max(100)).min(1).max(TOROB_PAGE_SIZE) }),
  z.object({ page_urls: z.array(z.string().max(2000)).min(1).max(TOROB_PAGE_SIZE) }),
  z.object({
    page: z.coerce.number().int().min(1).default(1),
    sort: z.enum(['date_added_desc', 'date_updated_desc']).default('date_added_desc'),
  }),
])
export type TorobRequest = z.output<typeof torobRequestSchema>

export interface TorobProduct {
  page_unique: string
  product_group_id: string
  page_url: string
  title: string
  current_price: number
  old_price?: number
  availability: 'instock' | 'outofstock'
  category_name?: string
  image_links: string[]
  short_desc?: string
  spec: Record<string, string>
  date_added: string
  date_updated: string
}

export interface TorobResponse {
  api_version: 'torob_api_v3'
  current_page: number
  total: number
  max_pages: number
  products: TorobProduct[]
}

// ---------------------------------------------------------------------------
// Request authentication: an EdDSA (Ed25519) JWT in X-Torob-Token
// ---------------------------------------------------------------------------

let cachedKey: { source: string, key: KeyObject } | undefined

/** Accepts Torob's key as PEM, or as the raw 32-byte key in base64/base64url/hex. */
export function parseEd25519PublicKey(source: string): KeyObject {
  if (cachedKey?.source === source) return cachedKey.key
  let key: KeyObject
  if (source.includes('BEGIN PUBLIC KEY')) {
    // .env files often hold the PEM on one line with literal "\n".
    key = createPublicKey(source.replace(/\\n/g, '\n'))
  } else {
    const raw = /^[0-9a-f]{64}$/i.test(source) ? Buffer.from(source, 'hex') : Buffer.from(source.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
    key = raw.length === 32
      ? createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') }, format: 'jwk' })
      : createPublicKey({ key: raw, format: 'der', type: 'spki' })
  }
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('NUXT_TOROB_PUBLIC_KEY is not an Ed25519 key')
  cachedKey = { source, key }
  return key
}

const hostOf = (value: string) => {
  try {
    return new URL(value.includes('://') ? value : `https://${value}`).host.replace(/^www\./, '').toLowerCase()
  } catch {
    return ''
  }
}

/**
 * Checks Torob's token: Ed25519 signature, exp/nbf (one minute of clock skew), and that the
 * audience is this shop's host — a token issued for another shop is rejected.
 */
export function verifyTorobToken(token: string, publicKey: string, shopUrl: string, now = Date.now()): { ok: true } | { ok: false, reason: string } {
  const parts = token.split('.')
  if (parts.length !== 3) return { ok: false, reason: 'malformed token' }
  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string]
  let header: { alg?: string }, payload: { exp?: number, nbf?: number, aud?: string | string[] }
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'))
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
  } catch {
    return { ok: false, reason: 'malformed token' }
  }
  if (header.alg !== 'EdDSA') return { ok: false, reason: `unexpected algorithm ${header.alg}` }

  const signed = verify(null, Buffer.from(`${headerB64}.${payloadB64}`), parseEd25519PublicKey(publicKey), Buffer.from(signatureB64, 'base64url'))
  if (!signed) return { ok: false, reason: 'bad signature' }

  const seconds = now / 1000
  const SKEW = 60
  if (typeof payload.exp !== 'number' || payload.exp + SKEW < seconds) return { ok: false, reason: 'token expired' }
  if (typeof payload.nbf === 'number' && payload.nbf - SKEW > seconds) return { ok: false, reason: 'token not yet valid' }
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud ?? '']
  if (!audiences.some(a => hostOf(a) === hostOf(shopUrl))) return { ok: false, reason: 'token is for another shop' }
  return { ok: true }
}

/** Throws unless the integration is on and the request carries a valid Torob token. */
export async function authorizeTorobRequest(headers: { token?: string, version?: string }) {
  const [settings, { torobPublicKey }] = [await getIntegrationSettings(), useIntegrationConfig()]
  if (!settings.torob.enabled || !torobPublicKey) throw new AppError('NOT_FOUND')
  const fail = async (reason: string) => {
    await recordIntegrationStatus('torob', { lastError: `${new Date().toISOString()} — ${reason}` })
    throw new AppError('UNAUTHORIZED', 'Invalid Torob token.')
  }
  if (!headers.token) return fail('request without X-Torob-Token')
  if (headers.version && headers.version !== '1') return fail(`unsupported token version ${headers.version}`)
  let result
  try {
    result = verifyTorobToken(headers.token, torobPublicKey, useAppContext().appUrl)
  } catch (error) {
    console.error('[torob] public key error', error)
    return fail('NUXT_TOROB_PUBLIC_KEY could not be read')
  }
  if (!result.ok) return fail(result.reason)
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

type VariantRow = {
  variantId: string, productId: string, name: string, slug: string, shortDescription: string | null, status: string,
  price: number, discountPrice: number | null, stock: number, isActive: boolean, categoryName: string | null,
  createdAt: Date, updatedAt: Date,
}

const baseSelect = () => useAppContext().db.select({
  variantId: productVariants.id, productId: products.id, name: products.name, slug: products.slug,
  shortDescription: products.shortDescription, status: products.status,
  price: productVariants.price, discountPrice: productVariants.discountPrice, stock: productVariants.stock, isActive: productVariants.isActive,
  categoryName: categories.name, createdAt: products.createdAt,
  updatedAt: sql<Date>`greatest(${products.updatedAt}, ${productVariants.updatedAt})`.mapWith(v => new Date(v as string)),
}).from(productVariants)
  .innerJoin(products, eq(productVariants.productId, products.id))
  .leftJoin(categories, eq(products.categoryId, categories.id))

/** Product slug and optional variant id from one of our product URLs, or null. */
function parseProductUrl(raw: string): { slug: string, variant: string | null } | null {
  try {
    const url = new URL(raw)
    const match = /^\/products\/([^/]+)\/?$/.exec(url.pathname)
    return match ? { slug: decodeURIComponent(match[1]!), variant: url.searchParams.get('variant') } : null
  } catch {
    return null
  }
}

async function toTorobProducts(rows: VariantRow[]): Promise<TorobProduct[]> {
  if (!rows.length) return []
  const { db, appUrl } = useAppContext()
  const productIds = [...new Set(rows.map(r => r.productId))]
  const variantIds = rows.map(r => r.variantId)
  const [images, productSpecs, variantSpecs] = await Promise.all([
    db.select({ productId: productImages.productId, alt: productImages.alt, media })
      .from(productImages).innerJoin(media, eq(productImages.mediaId, media.id))
      .where(inArray(productImages.productId, productIds)).orderBy(asc(productImages.sortOrder)),
    db.select({ productId: productAttributeValues.productId, attr: attributes.name, value: attributeValues.value })
      .from(productAttributeValues)
      .innerJoin(attributeValues, eq(productAttributeValues.attributeValueId, attributeValues.id))
      .innerJoin(attributes, eq(attributeValues.attributeId, attributes.id))
      .where(inArray(productAttributeValues.productId, productIds)),
    db.select({ variantId: variantAttributeValues.variantId, attr: attributes.name, value: attributeValues.value })
      .from(variantAttributeValues)
      .innerJoin(attributeValues, eq(variantAttributeValues.attributeValueId, attributeValues.id))
      .innerJoin(attributes, eq(attributeValues.attributeId, attributes.id))
      .where(inArray(variantAttributeValues.variantId, variantIds)),
  ])
  const absolute = (path: string) => new URL(path, appUrl).href

  return rows.map((r) => {
    const own = variantSpecs.filter(s => s.variantId === r.variantId)
    const spec: Record<string, string> = {}
    for (const s of productSpecs.filter(s => s.productId === r.productId)) spec[s.attr] = spec[s.attr] ? `${spec[s.attr]}، ${s.value}` : s.value
    for (const s of own) spec[s.attr] = s.value
    const sellable = r.status === 'published' && r.isActive && r.stock > 0
    const price = r.discountPrice ?? r.price
    return {
      page_unique: r.variantId,
      product_group_id: r.productId,
      page_url: absolute(`/products/${encodeURIComponent(r.slug)}?variant=${r.variantId}`),
      title: own.length ? `${r.name} - ${own.map(s => s.value).join(' ')}` : r.name,
      current_price: rialToToman(price),
      ...(r.discountPrice !== null ? { old_price: rialToToman(r.price) } : {}),
      availability: sellable ? 'instock' : 'outofstock',
      ...(r.categoryName ? { category_name: r.categoryName } : {}),
      image_links: images.filter(i => i.productId === r.productId).map(i => absolute(toMediaAsset(i.media, i.alt).sizes.large.url)),
      ...(r.shortDescription ? { short_desc: r.shortDescription } : {}),
      spec,
      date_added: r.createdAt.toISOString(),
      date_updated: r.updatedAt.toISOString(),
    }
  })
}

export async function torobProducts(request: TorobRequest): Promise<TorobResponse> {
  const listed = and(eq(products.status, 'published'), eq(productVariants.isActive, true))

  if ('page_uniques' in request) {
    const ids = request.page_uniques.filter(id => z.uuid().safeParse(id).success)
    // Unpublished or deactivated variants are still returned (as out of stock) so Torob can update them.
    const rows = ids.length ? await baseSelect().where(inArray(productVariants.id, ids)) : []
    return lookupResponse(await toTorobProducts(rows))
  }

  if ('page_urls' in request) {
    const wanted = request.page_urls.map(parseProductUrl).filter(u => u !== null)
    const slugs = [...new Set(wanted.map(w => w.slug))]
    const rows = slugs.length ? await baseSelect().where(inArray(products.slug, slugs)) : []
    const picked = rows.filter(r => wanted.some(w => w.slug === r.slug && (!w.variant || w.variant === r.variantId)))
    return lookupResponse(await toTorobProducts(picked))
  }

  const order = request.sort === 'date_updated_desc'
    ? [desc(sql`greatest(${products.updatedAt}, ${productVariants.updatedAt})`), asc(productVariants.id)]
    : [desc(products.createdAt), asc(productVariants.sortOrder), asc(productVariants.id)]
  const [rows, [total]] = await Promise.all([
    baseSelect().where(listed).orderBy(...order).limit(TOROB_PAGE_SIZE).offset((request.page - 1) * TOROB_PAGE_SIZE),
    useAppContext().db.select({ n: count() }).from(productVariants).innerJoin(products, eq(productVariants.productId, products.id)).where(listed),
  ])
  const n = total?.n ?? 0
  return {
    api_version: 'torob_api_v3',
    current_page: request.page,
    total: n,
    max_pages: Math.max(1, Math.ceil(n / TOROB_PAGE_SIZE)),
    products: await toTorobProducts(rows),
  }
}

function lookupResponse(list: TorobProduct[]): TorobResponse {
  return { api_version: 'torob_api_v3', current_page: 1, total: list.length, max_pages: 1, products: list }
}
