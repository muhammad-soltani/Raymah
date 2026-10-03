import { passwordChangeSchema } from '#shared/schemas/auth'
import { changePassword } from '~~/server/services/auth'

/** Set a password (first time) or change it; signs out other devices. */
export default defineApiHandler(async (event) => {
  const { user, sessionId } = await requireAuth(event)
  const input = await parseBody(event, passwordChangeSchema)
  await changePassword(user.id, input, sessionId)
  return ok(null)
})
