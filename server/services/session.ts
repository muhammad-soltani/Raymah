import { createHash, randomBytes } from 'node:crypto'
import { and, desc, eq, lt, ne } from 'drizzle-orm'
import { sessions } from '../db/schema'
import { useAppContext } from '../utils/context'

export const SESSION_TTL_MS = 30 * 24 * 3_600_000
/** lastSeen/expiry are refreshed at most this often, to avoid a write per request. */
const TOUCH_INTERVAL_MS = 24 * 3_600_000

export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export async function createSession(userId: string, meta: { userAgent?: string | null, ip?: string | null } = {}) {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS)
  await useAppContext().db.insert(sessions).values({
    id: hashToken(token),
    userId,
    expiresAt,
    userAgent: meta.userAgent?.slice(0, 300) ?? null,
    ip: meta.ip ?? null,
  })
  return { token, expiresAt }
}

/** Returns the session for a raw cookie token, sliding its expiry. Null if missing/expired. */
export async function validateSessionToken(token: string) {
  const { db } = useAppContext()
  const id = hashToken(token)
  const session = await db.query.sessions.findFirst({ where: eq(sessions.id, id) })
  if (!session) return null

  const now = Date.now()
  if (session.expiresAt.getTime() <= now) {
    await db.delete(sessions).where(eq(sessions.id, id))
    return null
  }

  if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    session.lastSeenAt = new Date(now)
    session.expiresAt = new Date(now + SESSION_TTL_MS)
    await db.update(sessions).set({ lastSeenAt: session.lastSeenAt, expiresAt: session.expiresAt }).where(eq(sessions.id, id))
  }
  return session
}

export async function deleteSession(sessionId: string) {
  await useAppContext().db.delete(sessions).where(eq(sessions.id, sessionId))
}

export async function deleteUserSessions(userId: string, exceptSessionId?: string) {
  const where = exceptSessionId
    ? and(eq(sessions.userId, userId), ne(sessions.id, exceptSessionId))
    : eq(sessions.userId, userId)
  await useAppContext().db.delete(sessions).where(where)
}

export async function listUserSessions(userId: string) {
  return useAppContext().db.select().from(sessions)
    .where(eq(sessions.userId, userId)).orderBy(desc(sessions.lastSeenAt))
}

export async function pruneExpiredSessions() {
  await useAppContext().db.delete(sessions).where(lt(sessions.expiresAt, new Date()))
}
