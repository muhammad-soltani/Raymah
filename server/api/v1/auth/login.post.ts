import { passwordLoginSchema } from '#shared/schemas/auth'
import { loginWithPassword, toAuthUser } from '~~/server/services/auth'

export default defineApiHandler(async (event) => {
  const input = await parseBody(event, passwordLoginSchema)
  const user = await loginWithPassword({ ...input, ip: getClientIp(event) })
  await startSession(event, user.id)
  return ok({ user: await toAuthUser(user) })
})
