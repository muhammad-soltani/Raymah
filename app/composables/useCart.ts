import type { ApiSuccess } from '#shared/types/api'
import type { CartView } from '#shared/types/commerce'
import { MAX_QUANTITY_PER_ITEM, type GuestCartItem } from '#shared/schemas/commerce'

const GUEST_KEY = 'cart:v1'

const EMPTY: CartView = { lines: [], itemCount: 0, subtotal: 0, shipping: 0, total: 0, blocked: false }

/**
 * Cart for both visitors and signed-in users.
 * - Signed in: stored on the server (`/api/v1/cart`).
 * - Guest: variant ids + quantities in localStorage, priced by `/api/v1/cart/preview`,
 *   and merged into the account right after login.
 * Prices and availability always come from the server.
 */
export function useCart() {
  const cart = useState<CartView | null>('cart', () => null)
  const { loggedIn } = useAuth()

  function readGuest(): GuestCartItem[] {
    try {
      const parsed = JSON.parse(localStorage.getItem(GUEST_KEY) ?? '[]')
      return Array.isArray(parsed) ? parsed.filter(i => typeof i?.variantId === 'string' && Number.isInteger(i?.quantity)) : []
    } catch {
      return []
    }
  }

  function writeGuest(items: GuestCartItem[]) {
    try {
      if (items.length) localStorage.setItem(GUEST_KEY, JSON.stringify(items))
      else localStorage.removeItem(GUEST_KEY)
    } catch {
      // Storage unavailable (private mode): the cart lives for this page view only.
    }
  }

  async function previewGuest(items: GuestCartItem[]) {
    if (!items.length) return EMPTY
    const res = await $fetch<ApiSuccess<CartView>>('/api/v1/cart/preview', { method: 'POST', body: { items } })
    // Keep stored quantities in line with what is actually available.
    writeGuest(res.data.lines.map(l => ({ variantId: l.variantId, quantity: Math.max(1, l.quantity) })))
    return res.data
  }

  async function refresh() {
    if (import.meta.server) return
    try {
      cart.value = loggedIn.value
        ? (await $fetch<ApiSuccess<CartView>>('/api/v1/cart')).data
        : await previewGuest(readGuest())
    } catch {
      cart.value ??= EMPTY
    }
  }

  /** Returns false when nothing could be added (e.g. already at the stock limit). */
  async function add(variantId: string, quantity = 1): Promise<boolean> {
    if (loggedIn.value) {
      const res = await $fetch<ApiSuccess<{ added: number, cart: CartView }>>('/api/v1/cart/items', { method: 'POST', body: { variantId, quantity } })
      cart.value = res.data.cart
      return res.data.added > 0
    }
    const items = readGuest()
    const existing = items.find(i => i.variantId === variantId)
    const before = existing?.quantity ?? 0
    if (existing) existing.quantity = Math.min(existing.quantity + quantity, MAX_QUANTITY_PER_ITEM)
    else items.push({ variantId, quantity: Math.min(quantity, MAX_QUANTITY_PER_ITEM) })
    cart.value = await previewGuest(items)
    const after = cart.value.lines.find(l => l.variantId === variantId)?.quantity ?? 0
    return after > before
  }

  async function setQuantity(variantId: string, quantity: number) {
    if (loggedIn.value) {
      cart.value = (await $fetch<ApiSuccess<CartView>>(`/api/v1/cart/items/${variantId}`, { method: 'PATCH', body: { quantity } })).data
      return
    }
    cart.value = await previewGuest(readGuest().map(i => (i.variantId === variantId ? { ...i, quantity } : i)))
  }

  async function remove(variantId: string) {
    if (loggedIn.value) {
      cart.value = (await $fetch<ApiSuccess<CartView>>(`/api/v1/cart/items/${variantId}`, { method: 'DELETE' })).data
      return
    }
    cart.value = await previewGuest(readGuest().filter(i => i.variantId !== variantId))
  }

  /** Call right after login: moves the guest cart into the account. */
  async function mergeGuest() {
    const items = readGuest()
    try {
      cart.value = items.length
        ? (await $fetch<ApiSuccess<CartView>>('/api/v1/cart/merge', { method: 'POST', body: { items } })).data
        : (await $fetch<ApiSuccess<CartView>>('/api/v1/cart')).data
      writeGuest([])
    } catch {
      // Keep the guest cart; it can be merged on a later login.
    }
  }

  const count = computed(() => cart.value?.itemCount ?? 0)

  return { cart, count, refresh, add, setQuantity, remove, mergeGuest }
}
