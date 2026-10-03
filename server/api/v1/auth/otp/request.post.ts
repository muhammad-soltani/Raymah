import { otpRequestSchema } from '#shared/schemas/auth'
import { findUserByPhone } from '~~/server/services/auth'
import { requestOtp } from '~~/server/services/otp'

/** Sends a login or password-reset code by SMS. */
export default defineApiHandler(async (event) => {
  const { phone, purpose } = await parseBody(event, otpRequestSchema)
  // For password reset, only send when an account exists — but respond identically either way.
  const send = purpose === 'login' || Boolean(await findUserByPhone(phone))
  return ok(await requestOtp({ phone, purpose, ip: getClientIp(event), send }))
})
