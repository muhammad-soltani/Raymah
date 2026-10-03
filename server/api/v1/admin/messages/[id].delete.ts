import { deleteContactMessage } from '~~/server/services/contact'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'contact.manage')
  await deleteContactMessage(parseUuidParam(event, 'id'))
  return ok(null)
})
