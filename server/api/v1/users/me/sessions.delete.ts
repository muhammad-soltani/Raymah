import { deleteUserSessions } from '~~/server/services/session'

/** Signs out every other device. */
export default defineApiHandler(async (event) => {
  const { user, sessionId } = await requireAuth(event)
  await deleteUserSessions(user.id, sessionId)
  return ok(null)
})
