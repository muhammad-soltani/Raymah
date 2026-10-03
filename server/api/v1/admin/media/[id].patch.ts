import { mediaUpdateSchema } from '#shared/schemas/catalog'
import { updateMediaAlt } from '~~/server/services/media'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'media.manage')
  const { alt } = await parseBody(event, mediaUpdateSchema)
  return ok(await updateMediaAlt(parseUuidParam(event, 'id'), alt))
})
