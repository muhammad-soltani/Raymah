import { listRoles } from '~~/server/services/role'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'user.view')
  return ok(await listRoles())
})
