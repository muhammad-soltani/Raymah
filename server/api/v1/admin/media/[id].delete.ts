import { deleteMedia } from '~~/server/services/media'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'media.manage')
  await deleteMedia(parseUuidParam(event, 'id'))
  return ok(null)
})
