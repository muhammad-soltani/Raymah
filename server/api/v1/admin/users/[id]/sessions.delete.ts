import { getAdminUser, revokeUserSessions } from '~~/server/services/admin-user'

/** Signs the user out of every device. */
export default defineApiHandler(async (event) => {
  await requirePermission(event, 'user.manage')
  const id = parseUuidParam(event, 'id')
  await revokeUserSessions(id)
  return ok(await getAdminUser(id))
})
