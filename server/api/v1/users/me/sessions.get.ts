import type { SessionInfo } from '#shared/types/auth'
import { listUserSessions } from '~~/server/services/session'

export default defineApiHandler(async (event) => {
  const { user, sessionId } = await requireAuth(event)
  const rows = await listUserSessions(user.id)
  // Expose a short opaque id, never the stored hash itself.
  const data: SessionInfo[] = rows.map(s => ({
    id: s.id.slice(0, 12),
    userAgent: s.userAgent,
    ip: s.ip,
    lastSeenAt: s.lastSeenAt.toISOString(),
    createdAt: s.createdAt.toISOString(),
    current: s.id === sessionId,
  }))
  return ok(data)
})
