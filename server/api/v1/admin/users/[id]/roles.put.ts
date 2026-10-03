import { userRolesSchema } from '#shared/schemas/admin'
import { getAdminUser, setUserRoles } from '~~/server/services/admin-user'

export default defineApiHandler(async (event) => {
  const { user } = await requirePermission(event, 'role.manage')
  const id = parseUuidParam(event, 'id')
  const { roleIds } = await parseBody(event, userRolesSchema)
  await setUserRoles(id, roleIds, user.id)
  return ok(await getAdminUser(id))
})
