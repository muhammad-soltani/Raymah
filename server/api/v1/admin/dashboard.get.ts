import { dashboard } from '~~/server/services/report'

/** Dashboard; each section is included only if the admin has the matching permission. */
export default defineApiHandler(async (event) => {
  const { user } = await requirePermission(event, 'admin.access')
  return ok(await dashboard(user.permissions))
})
