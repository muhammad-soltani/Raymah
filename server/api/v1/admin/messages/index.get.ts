import { adminContactListQuerySchema } from '#shared/schemas/content'
import { listContactMessages } from '~~/server/services/contact'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'contact.manage')
  const query = parseQuery(event, adminContactListQuerySchema)
  const { data, total } = await listContactMessages(query)
  return paginated(data, { page: query.page, perPage: query.perPage, total })
})
