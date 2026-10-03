import { mediaListQuerySchema } from '#shared/schemas/catalog'
import { listMedia } from '~~/server/services/media'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'media.manage')
  const query = parseQuery(event, mediaListQuerySchema)
  const { data, total } = await listMedia(query)
  return paginated(data, { page: query.page, perPage: query.perPage, total })
})
