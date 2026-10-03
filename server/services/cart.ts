import { and, asc, eq, inArray } from 'drizzle-orm'
import { MAX_QUANTITY_PER_ITEM, type GuestCartItem } from '#shared/schemas/commerce'
import type { CartIssue, CartLine, CartView } from '#shared/types/commerce'
import { attributes, attributeValues, cartItems, carts, products, productVariants, variantAttributeValues } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { getStoreConfig } from '../utils/store-config'
import { primaryImages } from './product'

type Db = ReturnType<typeof useAppContext>['db']
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export function shippingFor(subtotal: number, shipping: { flatFee: number, freeOver: number | null }) {
  if (subtotal <= 0) return 0
  if (shipping.freeOver !== null && subtotal >= shipping.freeOver) return 0
  return shipping.flatFee
}

/** "رنگ: آبی، اندازه: بزرگ" for each variant. */
export async function variantLabels(db: Db | Tx, variantIds: string[]) {
  const labels = new Map<string, string>()
  if (!variantIds.length) return labels
  const rows = await db.select({ variantId: variantAttributeValues.variantId, attr: attributes.name, value: attributeValues.value })
    .from(variantAttributeValues)
    .innerJoin(attributeValues, eq(variantAttributeValues.attributeValueId, attributeValues.id))
    .innerJoin(attributes, eq(attributeValues.attributeId, attributes.id))
    .where(inArray(variantAttributeValues.variantId, variantIds))
    .orderBy(asc(attributes.sortOrder), asc(attributes.id))
  for (const r of rows) {
    const part = `${r.attr}: ${r.value}`
    labels.set(r.variantId, labels.has(r.variantId) ? `${labels.get(r.variantId)}، ${part}` : part)
  }
  return labels
}

interface RequestedLine {
  variantId: string
  quantity: number
  seenUnitPrice?: number
}

/** Prices requested lines against the current catalog. Pure read; callers decide what to persist. */
export async function priceLines(requested: RequestedLine[]): Promise<CartView> {
  const { db } = useAppContext()
  const ids = [...new Set(requested.map(r => r.variantId))]
  const rows = ids.length
    ? await db.select({ variant: productVariants, product: { id: products.id, name: products.name, slug: products.slug, status: products.status } })
        .from(productVariants).innerJoin(products, eq(productVariants.productId, products.id))
        .where(inArray(productVariants.id, ids))
    : []
  const byId = new Map(rows.map(r => [r.variant.id, r]))
  const [images, labels, config] = await Promise.all([
    primaryImages([...new Set(rows.map(r => r.product.id))]),
    variantLabels(db, ids),
    getStoreConfig(),
  ])

  const lines: CartLine[] = requested.map((req) => {
    const row = byId.get(req.variantId)
    const issues: CartIssue[] = []
    if (!row || row.product.status !== 'published' || !row.variant.isActive) {
      return {
        variantId: req.variantId, productId: row?.product.id ?? null, productName: row?.product.name ?? 'کالای حذف‌شده',
        productSlug: null, variantLabel: labels.get(req.variantId) ?? null, image: row ? images.get(row.product.id) ?? null : null,
        unitPrice: 0, compareAtPrice: null, quantity: req.quantity, maxQuantity: 0, lineTotal: 0, issues: ['unavailable'],
      }
    }
    const { variant, product } = row
    const unitPrice = variant.discountPrice ?? variant.price
    const maxQuantity = Math.min(variant.stock, MAX_QUANTITY_PER_ITEM)
    let quantity = req.quantity
    if (maxQuantity === 0) issues.push('out_of_stock')
    else if (quantity > maxQuantity) {
      quantity = maxQuantity
      issues.push('quantity_reduced')
    }
    if (req.seenUnitPrice !== undefined && req.seenUnitPrice !== unitPrice) issues.push('price_changed')
    const counted = issues.includes('out_of_stock') ? 0 : quantity
    return {
      variantId: variant.id,
      productId: product.id,
      productName: product.name,
      productSlug: product.slug,
      variantLabel: labels.get(variant.id) ?? null,
      image: images.get(product.id) ?? null,
      unitPrice,
      compareAtPrice: variant.discountPrice !== null ? variant.price : null,
      quantity,
      maxQuantity,
      lineTotal: unitPrice * counted,
      issues,
    }
  })

  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0)
  const shipping = shippingFor(subtotal, config.shipping)
  return {
    lines,
    itemCount: lines.reduce((sum, l) => sum + (l.issues.some(i => i === 'unavailable' || i === 'out_of_stock') ? 0 : l.quantity), 0),
    subtotal,
    shipping,
    total: subtotal + shipping,
    blocked: lines.some(l => l.issues.includes('unavailable') || l.issues.includes('out_of_stock')),
  }
}

async function cartIdFor(userId: string, create: boolean) {
  const { db } = useAppContext()
  const existing = await db.query.carts.findFirst({ where: eq(carts.userId, userId) })
  if (existing || !create) return existing?.id ?? null
  const [row] = await db.insert(carts).values({ userId })
    .onConflictDoUpdate({ target: carts.userId, set: { updatedAt: new Date() } }).returning({ id: carts.id })
  return row!.id
}

/** The user's cart, re-validated. Over-stock quantities are lowered and seen prices refreshed. */
export async function getCart(userId: string): Promise<CartView> {
  const { db } = useAppContext()
  const cartId = await cartIdFor(userId, false)
  if (!cartId) return priceLines([])

  const items = await db.select().from(cartItems).where(eq(cartItems.cartId, cartId)).orderBy(asc(cartItems.createdAt))
  const view = await priceLines(items.map(i => ({ variantId: i.variantId, quantity: i.quantity, seenUnitPrice: i.seenUnitPrice })))

  // Persist corrections so the next view is clean (the issues are still reported this time).
  for (const line of view.lines) {
    const item = items.find(i => i.variantId === line.variantId)!
    const patch: Partial<typeof cartItems.$inferInsert> = {}
    if (line.issues.includes('quantity_reduced')) patch.quantity = line.quantity
    if (line.issues.includes('price_changed')) patch.seenUnitPrice = line.unitPrice
    if (Object.keys(patch).length) await db.update(cartItems).set(patch).where(eq(cartItems.id, item.id))
  }
  return view
}

async function purchasableVariant(variantId: string) {
  const [row] = await useAppContext().db.select({ variant: productVariants, status: products.status })
    .from(productVariants).innerJoin(products, eq(productVariants.productId, products.id))
    .where(eq(productVariants.id, variantId))
  if (!row || row.status !== 'published' || !row.variant.isActive) throw new AppError('NOT_FOUND', 'این کالا در دسترس نیست.')
  if (row.variant.stock <= 0) throw new AppError('OUT_OF_STOCK', 'این کالا ناموجود است.')
  return row.variant
}

/** Adds to the existing quantity, capped by stock and the per-item limit. */
export async function addToCart(userId: string, variantId: string, quantity: number) {
  const variant = await purchasableVariant(variantId)
  const { db } = useAppContext()
  const cartId = (await cartIdFor(userId, true))!
  const existing = await db.query.cartItems.findFirst({ where: and(eq(cartItems.cartId, cartId), eq(cartItems.variantId, variantId)) })
  const cap = Math.min(variant.stock, MAX_QUANTITY_PER_ITEM)
  const next = Math.min((existing?.quantity ?? 0) + quantity, cap)
  const unitPrice = variant.discountPrice ?? variant.price

  if (existing) await db.update(cartItems).set({ quantity: next, seenUnitPrice: unitPrice }).where(eq(cartItems.id, existing.id))
  else await db.insert(cartItems).values({ cartId, variantId, quantity: next, seenUnitPrice: unitPrice })
  return { added: next - (existing?.quantity ?? 0), limited: next < (existing?.quantity ?? 0) + quantity }
}

export async function setCartQuantity(userId: string, variantId: string, quantity: number) {
  const variant = await purchasableVariant(variantId)
  const cartId = await cartIdFor(userId, false)
  const updated = cartId
    ? await useAppContext().db.update(cartItems)
        .set({ quantity: Math.min(quantity, variant.stock, MAX_QUANTITY_PER_ITEM) })
        .where(and(eq(cartItems.cartId, cartId), eq(cartItems.variantId, variantId))).returning({ id: cartItems.id })
    : []
  if (!updated.length) throw new AppError('NOT_FOUND')
}

export async function removeFromCart(userId: string, variantId: string) {
  const cartId = await cartIdFor(userId, false)
  if (cartId) await useAppContext().db.delete(cartItems).where(and(eq(cartItems.cartId, cartId), eq(cartItems.variantId, variantId)))
}

/** Moves a guest's browser cart into their account after login. Unavailable items are skipped. */
export async function mergeGuestCart(userId: string, items: GuestCartItem[]) {
  for (const item of items) {
    try {
      await addToCart(userId, item.variantId, item.quantity)
    } catch (error) {
      if (!(error instanceof AppError)) throw error
    }
  }
}

/** Removes purchased variants from the user's cart (after a successful payment). */
export async function removePurchased(db: Db | Tx, userId: string, variantIds: string[]) {
  if (!variantIds.length) return
  const cart = await db.query.carts.findFirst({ where: eq(carts.userId, userId) })
  if (cart) await db.delete(cartItems).where(and(eq(cartItems.cartId, cart.id), inArray(cartItems.variantId, variantIds)))
}

export async function cartLinesForCheckout(userId: string) {
  const cartId = await cartIdFor(userId, false)
  if (!cartId) return []
  return useAppContext().db.select({ variantId: cartItems.variantId, quantity: cartItems.quantity })
    .from(cartItems).where(eq(cartItems.cartId, cartId)).orderBy(asc(cartItems.createdAt))
}
