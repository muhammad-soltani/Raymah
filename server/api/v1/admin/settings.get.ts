import { getStoreSettings } from '~~/server/services/settings'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'settings.manage')
  return ok(await getStoreSettings())
})
