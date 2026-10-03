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

/**
 * Whether this request reached us over HTTPS — directly, or via a trusted proxy/CDN that
 * terminated TLS (X-Forwarded-Proto). Decides the cookie's Secure flag: a Secure cookie sent
 * over plain HTTP is silently dropped by the browser, which looks like "login does nothing".
 */
export function isHttpsRequest(event: H3Event): boolean {
  const { trustProxy } = useRuntimeConfig(event)
  return getRequestProtocol(event, { xForwardedProto: Boolean(trustProxy) }) === 'https'
}

let warnedInsecure = false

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
  const secure = isHttpsRequest(event)
  if (!secure && useAppContext().appUrl.startsWith('https://') && !warnedInsecure) {
    warnedInsecure = true
    console.warn(`[auth] NUXT_PUBLIC_APP_URL is ${useAppContext().appUrl} but login requests arrive over plain HTTP. `
      + 'Serve the site over HTTPS (or set NUXT_TRUST_PROXY=true if a proxy/CDN terminates TLS); session cookies are not marked Secure.')
  }
  setCookie(event, SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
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
