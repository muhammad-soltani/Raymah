import { eq } from 'drizzle-orm'
import type { DigikalaSyncResult } from '#shared/types/admin'
import { products, productVariants } from '../db/schema'
import { createDigikalaClient, DigikalaError } from '../providers/digikala'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { getIntegrationSettings, recordIntegrationStatus, useIntegrationConfig } from './integrations'

/**
 * One-way sync of price and stock from this shop to the seller's Digikala listings.
 * A Digikala variant is matched to the shop variant whose SKU equals its supplier code.
 * Only values that differ are sent. Orders placed on Digikala are not pulled back here.
 */

const MAX_LISTED = 50
let running: Promise<DigikalaSyncResult> | null = null

/** Price on Digikala: the shop's selling price plus the markup, rounded up to 1,000 Rial (100 Toman). */
export function digikalaPrice(rial: number, markupPercent: number) {
  // rial × (100 + markup) is exact for whole and one-decimal markups; ×1.1 in floating point is not
  // (1,500,000 × 1.1 = 1,650,000.0000000002, which would round up to the next 1,000).
  const marked = Math.round(rial * (100 + markupPercent)) / 100
  return Math.ceil(marked / 1000) * 1000
}

export async function syncDigikala(options: { dryRun: boolean }): Promise<DigikalaSyncResult> {
  // One run at a time: a scheduled sync and a button press must not push twice.
  if (running) {
    if (!options.dryRun) throw new AppError('CONFLICT', 'همگام‌سازی دیجی‌کالا در حال اجراست؛ کمی بعد دوباره تلاش کنید.')
    await running.catch(() => null)
  }
  const run = doSync(options.dryRun)
  if (!options.dryRun) running = run
  try {
    return await run
  } finally {
    if (running === run) running = null
  }
}

async function doSync(dryRun: boolean): Promise<DigikalaSyncResult> {
  const { digikalaApiToken, digikalaBaseUrl } = useIntegrationConfig()
  if (!digikalaApiToken) throw new AppError('VALIDATION_ERROR', 'توکن API دیجی‌کالا روی سرور تنظیم نشده است (NUXT_DIGIKALA_API_TOKEN).')
  const settings = (await getIntegrationSettings()).digikala
  const client = createDigikalaClient({ token: digikalaApiToken, baseUrl: digikalaBaseUrl })
  const result: DigikalaSyncResult = { at: new Date().toISOString(), dryRun, changes: [], unchanged: 0, unmatched: [], withoutSku: 0, errors: [] }

  try {
    const [remote, local] = await Promise.all([
      client.listVariants(),
      useAppContext().db.select({
        sku: productVariants.sku, price: productVariants.price, discountPrice: productVariants.discountPrice,
        stock: productVariants.stock, isActive: productVariants.isActive, status: products.status,
      }).from(productVariants).innerJoin(products, eq(productVariants.productId, products.id)),
    ])

    const bySku = new Map<string, typeof local[number]>()
    for (const v of local) {
      if (v.sku) bySku.set(v.sku.trim(), v)
      else if (v.isActive && v.status === 'published') result.withoutSku++
    }
    const matched = new Set<string>()

    for (const dk of remote) {
      const ours = dk.supplierCode ? bySku.get(dk.supplierCode) : undefined
      if (!ours) continue
      matched.add(dk.supplierCode!)
      const change: DigikalaSyncResult['changes'][number] = { sku: dk.supplierCode!, digikalaVariantId: dk.id, title: dk.title }
      if (settings.syncPrice) {
        const price = digikalaPrice(ours.discountPrice ?? ours.price, settings.priceMarkupPercent)
        if (dk.price !== price) change.price = { from: dk.price ?? 0, to: price }
      }
      if (settings.syncStock) {
        // Hidden or deactivated in the shop → not sellable on Digikala either.
        const stock = ours.isActive && ours.status === 'published' ? ours.stock : 0
        if (dk.sellerStock !== stock) change.stock = { from: dk.sellerStock ?? 0, to: stock }
      }
      if (!change.price && !change.stock) {
        result.unchanged++
        continue
      }
      result.changes.push(change)
      if (dryRun) continue
      try {
        await client.updateVariant(dk.id, { price: change.price?.to, sellerStock: change.stock?.to })
      } catch (error) {
        result.errors.push(`${dk.supplierCode}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    for (const [sku, v] of bySku) {
      if (!matched.has(sku) && v.isActive && v.status === 'published') result.unmatched.push(sku)
    }
    result.unmatched = result.unmatched.slice(0, MAX_LISTED)
  } catch (error) {
    if (!(error instanceof DigikalaError)) throw error
    result.errors.push(error.message)
  }

  if (!dryRun) await recordIntegrationStatus('digikala', { lastSync: { ...result, changes: result.changes.slice(0, MAX_LISTED) } })
  return result
}

/** Called by the scheduler: syncs only when switched on and configured. */
export async function scheduledDigikalaSync() {
  const { digikalaApiToken } = useIntegrationConfig()
  if (!digikalaApiToken || !(await getIntegrationSettings()).digikala.enabled || running) return null
  return syncDigikala({ dryRun: false })
}
