import { deleteRole } from '~~/server/services/role'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'role.manage')
  await deleteRole(parseIntParam(event, 'id'))
  return ok(null)
})
