import { roleInputSchema } from '#shared/schemas/admin'
import { listRoles, saveRole } from '~~/server/services/role'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'role.manage')
  const input = await parseBody(event, roleInputSchema)
  const id = await saveRole(null, input)
  setResponseStatus(event, 201)
  return ok((await listRoles()).find(r => r.id === id))
})
