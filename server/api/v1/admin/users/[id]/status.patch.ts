import { userStatusSchema } from '#shared/schemas/admin'
import { getAdminUser, setUserStatus } from '~~/server/services/admin-user'

/** Block / unblock. Blocking signs the user out everywhere. */
export default defineApiHandler(async (event) => {
  const { user } = await requirePermission(event, 'user.manage')
  const id = parseUuidParam(event, 'id')
  const { status } = await parseBody(event, userStatusSchema)
  await setUserStatus(id, status, user.id)
  return ok(await getAdminUser(id))
})
