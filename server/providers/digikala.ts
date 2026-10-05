/**
 * Digikala seller API v1 (seller.digikala.com/api/v1), authenticated with the token from the
 * seller panel's API page. Only the two calls the price/stock sync needs are implemented.
 */
export interface DigikalaVariant {
  id: number
  title: string
  /** The seller's own code for the variant (کد تأمین‌کننده); matched to this shop's SKU. */
  supplierCode: string | null
  /** Selling price in Rial. */
  price: number | null
  /** Stock held in the seller's own warehouse. */
  sellerStock: number | null
}

interface RawVariant {
  id: number
  title?: string
  supplier_code?: string | null
  price?: { selling_price?: number | string | null } | null
  stock?: { in_seller_warehouse?: number | string | null } | null
}

interface Envelope<T> {
  status?: string
  data?: T
  message?: string
  errors?: unknown
}

export class DigikalaError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'DigikalaError'
  }
}

const DEFAULT_BASE_URL = 'https://seller.digikala.com/api/v1'
const MAX_PAGES = 200

export function createDigikalaClient(options: { token: string, baseUrl?: string }) {
  if (!options.token) throw new DigikalaError('Digikala API token is not configured')
  const base = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '')

  async function call<T>(method: 'GET' | 'PUT', path: string, init: { query?: Record<string, unknown>, body?: URLSearchParams } = {}) {
    let res
    try {
      res = await $fetch.raw<Envelope<T>>(`${base}/${path}`, {
        method,
        query: init.query,
        body: init.body,
        headers: { authorization: options.token, accept: 'application/json' },
        responseType: 'json',
        timeout: 20_000,
        ignoreResponseError: true,
      })
    } catch (error) {
      throw new DigikalaError(`Digikala request failed (${path})`, { cause: error })
    }
    const data = res._data
    if (res.status === 401 || res.status === 403) throw new DigikalaError('Digikala rejected the API token (check NUXT_DIGIKALA_API_TOKEN)')
    if (res.status >= 400 || data?.status !== 'ok') {
      throw new DigikalaError(`Digikala error on ${path} (HTTP ${res.status}): ${data?.message ?? JSON.stringify(data?.errors ?? data ?? null).slice(0, 200)}`)
    }
    return data.data as T
  }

  const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))

  return {
    /** Every variant in the seller account, page by page. */
    async listVariants(): Promise<DigikalaVariant[]> {
      const all: DigikalaVariant[] = []
      for (let page = 1; page <= MAX_PAGES; page++) {
        const data = await call<{ items?: RawVariant[], pager?: { total_page?: number } }>('GET', 'variants/', { query: { page } })
        for (const v of data.items ?? []) {
          all.push({
            id: v.id,
            title: v.title ?? '',
            supplierCode: v.supplier_code?.trim() || null,
            price: num(v.price?.selling_price),
            sellerStock: num(v.stock?.in_seller_warehouse),
          })
        }
        if (!data.items?.length || page >= (data.pager?.total_page ?? 1)) break
      }
      return all
    },

    /** Updates price (Rial) and/or seller-warehouse stock of one Digikala variant. */
    async updateVariant(id: number, change: { price?: number, sellerStock?: number }) {
      const body = new URLSearchParams()
      if (change.price !== undefined) body.set('price', String(change.price))
      if (change.sellerStock !== undefined) body.set('seller_stock', String(change.sellerStock))
      await call('PUT', `variants/${id}/`, { body })
    },
  }
}

export type DigikalaClient = ReturnType<typeof createDigikalaClient>
