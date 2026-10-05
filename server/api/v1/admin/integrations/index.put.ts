import { integrationSettingsSchema } from '#shared/schemas/admin'
import { saveIntegrationSettings } from '~~/server/services/integrations'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'settings.manage')
  return ok(await saveIntegrationSettings(await parseBody(event, integrationSettingsSchema)))
})
