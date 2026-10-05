import type { IntegrationSettingsInput } from '#shared/schemas/admin'
import type { AdminIntegrations, DigikalaSyncResult, IntegrationSettings } from '#shared/types/admin'
import { settings } from '../db/schema'
import { useAppContext } from '../utils/context'

const SETTINGS_KEY = 'integrations'
const STATUS_KEY = 'integrations_status'

const DEFAULTS: IntegrationSettings = {
  torob: { enabled: false },
  digikala: { enabled: false, syncPrice: true, syncStock: true, priceMarkupPercent: 0 },
}

/** Last activity per integration, shown on the admin page. */
interface IntegrationStatus {
  torob?: { lastRequestAt?: string, lastError?: string | null }
  digikala?: { lastSync?: DigikalaSyncResult }
}

async function readRow<T>(key: string): Promise<Partial<T>> {
  const row = await useAppContext().db.query.settings.findFirst({ where: (s, { eq }) => eq(s.key, key) })
  return (row?.value ?? {}) as Partial<T>
}

async function writeRow(key: string, value: unknown) {
  await useAppContext().db.insert(settings).values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } })
}

export async function getIntegrationSettings(): Promise<IntegrationSettings> {
  const stored = await readRow<IntegrationSettings>(SETTINGS_KEY)
  return {
    torob: { ...DEFAULTS.torob, ...stored.torob },
    digikala: { ...DEFAULTS.digikala, ...stored.digikala },
  }
}

export async function getIntegrationStatus(): Promise<IntegrationStatus> {
  return readRow<IntegrationStatus>(STATUS_KEY) as Promise<IntegrationStatus>
}

/** Merges one integration's status into the stored status (read-modify-write; runs rarely). */
export async function recordIntegrationStatus<K extends keyof IntegrationStatus>(key: K, value: IntegrationStatus[K]) {
  const current = await getIntegrationStatus()
  await writeRow(STATUS_KEY, { ...current, [key]: { ...current[key], ...value } })
}

export async function getAdminIntegrations(): Promise<AdminIntegrations> {
  const { torobPublicKey, digikalaApiToken } = useIntegrationConfig()
  const [s, status] = await Promise.all([getIntegrationSettings(), getIntegrationStatus()])
  return {
    torob: {
      enabled: s.torob.enabled,
      publicKeyConfigured: Boolean(torobPublicKey),
      endpointUrl: new URL('/torob_api/v3/products', useAppContext().appUrl).href,
      lastRequestAt: status.torob?.lastRequestAt ?? null,
      lastError: status.torob?.lastError ?? null,
    },
    digikala: {
      ...s.digikala,
      tokenConfigured: Boolean(digikalaApiToken),
      lastSync: status.digikala?.lastSync ?? null,
    },
  }
}

export async function saveIntegrationSettings(input: IntegrationSettingsInput) {
  await writeRow(SETTINGS_KEY, input)
  return getAdminIntegrations()
}

/** Secrets for integrations live in .env (via the app context), never in the database. */
export function useIntegrationConfig() {
  return useAppContext().integrations
}
