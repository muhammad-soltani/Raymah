import { adminUserListQuerySchema } from '#shared/schemas/admin'
import { listUsers } from '~~/server/services/admin-user'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'user.view')
  const query = parseQuery(event, adminUserListQuerySchema)
  const { data, total } = await listUsers(query)
  return paginated(data, { page: query.page, perPage: query.perPage, total })
})
