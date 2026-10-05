import { getAdminIntegrations } from '~~/server/services/integrations'

/** Torob and Digikala: on/off state, whether their secrets are set, and last activity. */
export default defineApiHandler(async (event) => {
  await requirePermission(event, 'settings.manage')
  return ok(await getAdminIntegrations())
})
