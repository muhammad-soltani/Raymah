import { storeSettingsSchema } from '#shared/schemas/admin'
import { saveStoreSettings } from '~~/server/services/settings'

/** Store branding, contact, social, SEO defaults and shipping — applied immediately, no rebuild. */
export default defineApiHandler(async (event) => {
  await requirePermission(event, 'settings.manage')
  const input = await parseBody(event, storeSettingsSchema)
  return ok(await saveStoreSettings(input))
})
