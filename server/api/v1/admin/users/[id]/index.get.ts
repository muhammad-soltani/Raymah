import { getAdminUser } from '~~/server/services/admin-user'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'user.view')
  return ok(await getAdminUser(parseUuidParam(event, 'id')))
})
