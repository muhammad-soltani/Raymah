import { contactStatusSchema } from '#shared/schemas/content'
import { setContactStatus } from '~~/server/services/contact'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'contact.manage')
  const { status } = await parseBody(event, contactStatusSchema)
  return ok(await setContactStatus(parseUuidParam(event, 'id'), status))
})
