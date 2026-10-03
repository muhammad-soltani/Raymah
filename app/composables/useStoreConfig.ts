import type { ApiSuccess } from '#shared/types/api'
import type { PublicStoreConfig } from '#shared/types/store'
import { storeConfig as defaults } from '../../store.config'

/** Current store branding/config. Loaded once on the server by plugins/store-config.ts. */
export function useStoreConfig() {
  return useState<PublicStoreConfig>('store-config', () => defaults)
}

export async function loadStoreConfig() {
  const state = useStoreConfig()
  try {
    const res = await $fetch<ApiSuccess<PublicStoreConfig>>('/api/v1/settings/public')
    state.value = res.data
  } catch {
    // Keep file defaults; the API logs the underlying problem.
  }
}
