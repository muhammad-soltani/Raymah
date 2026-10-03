import { otpVerifySchema } from '#shared/schemas/auth'
import { loginWithOtp, toAuthUser } from '~~/server/services/auth'

/** Verifies a login code; creates the account on first login (registration). */
export default defineApiHandler(async (event) => {
  const input = await parseBody(event, otpVerifySchema)
  const { user, isNew } = await loginWithOtp(input)
  await startSession(event, user.id)
  return ok({ user: await toAuthUser(user), isNew })
})
