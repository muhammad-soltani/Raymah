import type { H3Event } from 'h3'
import type { AuthUser } from '#shared/types/auth'
import type { Permission } from '#shared/utils/permissions'
import { findUserById, toAuthUser } from '../services/auth'
import { createSession, deleteSession, validateSessionToken } from '../services/session'
import { AppError } from './api'
import { useAppContext } from './context'

export const SESSION_COOKIE = 'sid'
/**
 * The cookie outlives the session on purpose: the DB row (with sliding expiry) is the
 * source of truth, so active users are never logged out by a stale cookie expiry.
 */
const COOKIE_MAX_AGE_S = 365 * 24 * 3600

export interface AuthState {
  user: AuthUser
  sessionId: string
}

declare module 'h3' {
  interface H3EventContext {
    /** undefined = not resolved yet; null = anonymous. */
    auth?: AuthState | null
  }
}

export function getClientIp(event: H3Event): string | null {
  const { trustProxy } = useRuntimeConfig(event)
  return getRequestIP(event, { xForwardedFor: Boolean(trustProxy) }) ?? null
}

/** Resolves the current user from the session cookie (once per request). */
export async function getAuth(event: H3Event): Promise<AuthState | null> {
  if (event.context.auth !== undefined) return event.context.auth
  event.context.auth = null

  const token = getCookie(event, SESSION_COOKIE)
  if (!token) return null

  const session = await validateSessionToken(token)
  const user = session && await findUserById(session.userId)
  if (!session || !user || user.status !== 'active') {
    deleteCookie(event, SESSION_COOKIE, { path: '/' })
    return null
  }

  event.context.auth = { user: await toAuthUser(user), sessionId: session.id }
  return event.context.auth
}

export async function requireAuth(event: H3Event): Promise<AuthState> {
  const auth = await getAuth(event)
  if (!auth) throw new AppError('UNAUTHORIZED')
  return auth
}

export async function requirePermission(event: H3Event, permission: Permission): Promise<AuthState> {
  const auth = await requireAuth(event)
  if (!auth.user.permissions.includes(permission)) throw new AppError('FORBIDDEN')
  return auth
}

/** Creates a session for the user and sets the httpOnly cookie. */
export async function startSession(event: H3Event, userId: string) {
  // Rotate: a login never reuses a session that existed before it.
  const previous = getCookie(event, SESSION_COOKIE)
  if (previous) await endSession(event)

  const { token } = await createSession(userId, {
    userAgent: getRequestHeader(event, 'user-agent') ?? null,
    ip: getClientIp(event),
  })
  setCookie(event, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: useAppContext().secureCookies,
    sameSite: 'lax',
    path: '/',
    maxAge: COOKIE_MAX_AGE_S,
  })
  event.context.auth = undefined
}

export async function endSession(event: H3Event) {
  const auth = await getAuth(event)
  if (auth) await deleteSession(auth.sessionId)
  deleteCookie(event, SESSION_COOKIE, { path: '/' })
  event.context.auth = null
}
