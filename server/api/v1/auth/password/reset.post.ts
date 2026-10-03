import { passwordResetSchema } from '#shared/schemas/auth'
import { resetPassword, toAuthUser } from '~~/server/services/auth'

/** Sets a new password using a reset code, signs out all devices, then signs in here. */
export default defineApiHandler(async (event) => {
  const input = await parseBody(event, passwordResetSchema)
  const user = await resetPassword(input)
  await startSession(event, user.id)
  return ok({ user: await toAuthUser(user) })
})
