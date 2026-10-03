import { profileUpdateSchema } from '#shared/schemas/auth'
import { toAuthUser, updateProfile } from '~~/server/services/auth'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const input = await parseBody(event, profileUpdateSchema)
  return ok(await toAuthUser(await updateProfile(user.id, input)))
})
