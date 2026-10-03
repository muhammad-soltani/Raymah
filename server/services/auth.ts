import { hash, verify } from '@node-rs/argon2'
import { eq } from 'drizzle-orm'
import type { AuthUser } from '#shared/types/auth'
import { users } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { verifyOtp } from './otp'
import { assertWithinLimit, clearEvents, recordEvent } from './rate-limit'
import { assignRole, getUserRolesAndPermissions } from './rbac'
import { deleteUserSessions } from './session'

type UserRow = typeof users.$inferSelect

const LOGIN_FAILURE_LIMIT = { perPhone: 5, perIp: 30, windowMs: 15 * 60_000 }
const INVALID_CREDENTIALS = 'شماره موبایل یا رمز عبور نادرست است.'

// A fixed hash so login takes the same time whether or not the account exists.
let dummyHash: Promise<string> | undefined
function getDummyHash() {
  dummyHash ??= hash('timing-equalizer-password')
  return dummyHash
}

export function hashPassword(password: string) {
  return hash(password)
}

export async function toAuthUser(user: UserRow): Promise<AuthUser> {
  const { roles, permissions } = await getUserRolesAndPermissions(user.id)
  return {
    id: user.id,
    phone: user.phone,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    hasPassword: Boolean(user.passwordHash),
    roles,
    permissions,
  }
}

export async function findUserById(id: string) {
  return useAppContext().db.query.users.findFirst({ where: eq(users.id, id) })
}

export async function findUserByPhone(phone: string) {
  return useAppContext().db.query.users.findFirst({ where: eq(users.phone, phone) })
}

function assertActive(user: UserRow) {
  if (user.status !== 'active') throw new AppError('FORBIDDEN', 'حساب کاربری شما غیرفعال شده است.')
}

/**
 * Verifies a login OTP. Existing users are logged in; new phones get an account
 * (this is also how registration works).
 */
export async function loginWithOtp(input: { phone: string, code: string, firstName?: string, lastName?: string }) {
  await verifyOtp(input.phone, 'login', input.code)
  const { db } = useAppContext()

  let user = await findUserByPhone(input.phone)
  let isNew = false
  if (!user) {
    const [created] = await db.insert(users).values({
      phone: input.phone,
      phoneVerifiedAt: new Date(),
      firstName: input.firstName ?? null,
      lastName: input.lastName ?? null,
    }).onConflictDoNothing().returning()
    // A concurrent request may have created it first.
    user = created ?? await findUserByPhone(input.phone)
    isNew = Boolean(created)
    await assignRole(user!.id, 'user')
  } else if (!user.phoneVerifiedAt) {
    [user] = await db.update(users).set({ phoneVerifiedAt: new Date() }).where(eq(users.id, user.id)).returning()
  }

  assertActive(user!)
  return { user: user!, isNew }
}

export async function loginWithPassword(input: { phone: string, password: string, ip?: string | null }) {
  const phoneKey = `login:phone:${input.phone}`
  const ipKey = input.ip ? `login:ip:${input.ip}` : null
  await assertWithinLimit(phoneKey, LOGIN_FAILURE_LIMIT.perPhone, LOGIN_FAILURE_LIMIT.windowMs)
  if (ipKey) await assertWithinLimit(ipKey, LOGIN_FAILURE_LIMIT.perIp, LOGIN_FAILURE_LIMIT.windowMs)

  const user = await findUserByPhone(input.phone)
  const valid = user?.passwordHash
    ? await verify(user.passwordHash, input.password)
    : (await verify(await getDummyHash(), input.password), false)

  if (!user || !valid) {
    await recordEvent(phoneKey)
    if (ipKey) await recordEvent(ipKey)
    throw new AppError('UNAUTHORIZED', INVALID_CREDENTIALS, { password: INVALID_CREDENTIALS })
  }

  assertActive(user)
  await clearEvents(phoneKey)
  return user
}

/** Resets the password via a reset OTP and signs out every existing session. */
export async function resetPassword(input: { phone: string, code: string, password: string }) {
  await verifyOtp(input.phone, 'reset_password', input.code)
  const user = await findUserByPhone(input.phone)
  // The code was only ever sent if an account existed.
  if (!user) throw new AppError('VALIDATION_ERROR', 'کد تأیید نادرست است یا منقضی شده.')
  assertActive(user)

  const [updated] = await useAppContext().db.update(users)
    .set({ passwordHash: await hashPassword(input.password), phoneVerifiedAt: user.phoneVerifiedAt ?? new Date() })
    .where(eq(users.id, user.id)).returning()
  await deleteUserSessions(user.id)
  return updated!
}

/** Sets or changes the password. Requires the current password if one exists. */
export async function changePassword(userId: string, input: { currentPassword?: string, newPassword: string }, currentSessionId: string) {
  const user = await findUserById(userId)
  if (!user) throw new AppError('NOT_FOUND')

  if (user.passwordHash) {
    const ok = input.currentPassword ? await verify(user.passwordHash, input.currentPassword) : false
    if (!ok) {
      const message = 'رمز عبور فعلی نادرست است.'
      throw new AppError('VALIDATION_ERROR', message, { currentPassword: message })
    }
  }

  await useAppContext().db.update(users).set({ passwordHash: await hashPassword(input.newPassword) }).where(eq(users.id, userId))
  // Keep this device signed in; sign out everywhere else.
  await deleteUserSessions(userId, currentSessionId)
}

export async function updateProfile(userId: string, input: { firstName: string, lastName: string, email: string | null }) {
  const [user] = await useAppContext().db.update(users).set(input).where(eq(users.id, userId)).returning()
  if (!user) throw new AppError('NOT_FOUND')
  return user
}
