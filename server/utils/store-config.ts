import type { PublicStoreConfig, StoreConfig } from '#shared/types/store'
import { storeConfig } from '../../store.config'
import { useAppContext } from './context'

const CACHE_TTL_MS = 60_000
let cached: { value: StoreConfig, expiresAt: number } | undefined

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] }

/** Merges one level of nested objects (store config is at most two levels deep). */
function mergeConfig(base: StoreConfig, override: DeepPartial<StoreConfig>): StoreConfig {
  const result: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined || value === null) continue
    const current = result[key]
    result[key] = typeof value === 'object' && typeof current === 'object' ? { ...current, ...value } : value
  }
  return result as unknown as StoreConfig
}

/** Store config = file defaults overridden by the admin-editable `store` setting. */
export async function getStoreConfig(): Promise<StoreConfig> {
  if (cached && cached.expiresAt > Date.now()) return cached.value

  let override: DeepPartial<StoreConfig> = {}
  try {
    const row = await useAppContext().db.query.settings.findFirst({ where: (s, { eq }) => eq(s.key, 'store') })
    if (row?.value && typeof row.value === 'object') override = row.value as DeepPartial<StoreConfig>
  } catch (error) {
    // Site must still render with defaults if the database is unavailable.
    console.error('[store-config] failed to load settings, using defaults', error)
  }

  const value = mergeConfig(storeConfig, override)
  cached = { value, expiresAt: Date.now() + CACHE_TTL_MS }
  return value
}

export function invalidateStoreConfig() {
  cached = undefined
}

export async function getPublicStoreConfig(): Promise<PublicStoreConfig> {
  return getStoreConfig()
}
