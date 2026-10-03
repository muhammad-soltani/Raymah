import { deleteAttribute } from '~~/server/services/attribute'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'product.manage')
  await deleteAttribute(parseIntParam(event, 'id'))
  return ok(null)
})
