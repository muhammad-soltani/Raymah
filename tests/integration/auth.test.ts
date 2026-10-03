import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { otpCodes, sessions } from '../../server/db/schema'
import { createAddress, deleteAddress, listAddresses, updateAddress } from '../../server/services/address'
import { changePassword, loginWithOtp, loginWithPassword, resetPassword } from '../../server/services/auth'
import { OTP_POLICY, requestOtp } from '../../server/services/otp'
import { ensureAdmin, getUserRolesAndPermissions, syncRolesAndPermissions } from '../../server/services/rbac'
import { createSession, deleteUserSessions, validateSessionToken } from '../../server/services/session'
import { AppError } from '../../server/utils/api'
import { ALL_PERMISSIONS } from '../../shared/utils/permissions'
import { setupTestDb, TEST_DATABASE_URL } from './setup'

type TestDb = Awaited<ReturnType<typeof setupTestDb>>

async function expectAppError(promise: Promise<unknown>, code: AppError['code']) {
  const error = await promise.then(() => null, (e: unknown) => e)
  expect(error).toBeInstanceOf(AppError)
  expect((error as AppError).code).toBe(code)
}

describe.skipIf(!TEST_DATABASE_URL)('auth (integration)', () => {
  let t: TestDb

  beforeAll(async () => {
    t = await setupTestDb()
    await syncRolesAndPermissions()
  })
  beforeEach(() => t.reset())
  afterAll(() => t.close())

  /** Requests a code and returns it, bypassing the resend cooldown. */
  async function getCode(phone: string, purpose: 'login' | 'reset_password' = 'login') {
    await t.db.update(otpCodes).set({ createdAt: new Date(Date.now() - 61_000) }).where(eq(otpCodes.phone, phone))
    await requestOtp({ phone, purpose })
    return t.recorder.lastCode(phone)!
  }

  async function registerUser(phone = '09120000001') {
    const { user } = await loginWithOtp({ phone, code: await getCode(phone), firstName: 'سارا', lastName: 'احمدی' })
    return user
  }

  describe('OTP', () => {
    it('registers a new user with the user role on first verification', async () => {
      const code = await getCode('09121111111')
      expect(code).toMatch(/^\d{5}$/)

      const { user, isNew } = await loginWithOtp({ phone: '09121111111', code, firstName: 'سارا' })
      expect(isNew).toBe(true)
      expect(user.phoneVerifiedAt).not.toBeNull()
      expect(user.firstName).toBe('سارا')
      expect((await getUserRolesAndPermissions(user.id)).roles).toEqual(['user'])

      // The same code cannot be used twice.
      await expectAppError(loginWithOtp({ phone: '09121111111', code }), 'VALIDATION_ERROR')
    })

    it('logs an existing user in without creating a duplicate', async () => {
      const first = await registerUser()
      const { user, isNew } = await loginWithOtp({ phone: first.phone, code: await getCode(first.phone) })
      expect(isNew).toBe(false)
      expect(user.id).toBe(first.id)
    })

    it('enforces the resend cooldown', async () => {
      await requestOtp({ phone: '09122222222', purpose: 'login' })
      await expectAppError(requestOtp({ phone: '09122222222', purpose: 'login' }), 'RATE_LIMITED')
    })

    it('caps codes per phone per hour', async () => {
      for (let i = 0; i < OTP_POLICY.maxPerPhonePerHour; i++) await getCode('09123333333')
      await t.db.update(otpCodes).set({ createdAt: new Date(Date.now() - 61_000) }).where(eq(otpCodes.phone, '09123333333'))
      await expectAppError(requestOtp({ phone: '09123333333', purpose: 'login' }), 'RATE_LIMITED')
    })

    it('locks a code after too many wrong attempts', async () => {
      const code = await getCode('09124444444')
      const wrong = code === '11111' ? '22222' : '11111'
      for (let i = 0; i < OTP_POLICY.maxVerifyAttempts; i++) {
        await expectAppError(loginWithOtp({ phone: '09124444444', code: wrong }), 'VALIDATION_ERROR')
      }
      // Even the correct code is now rejected.
      await expectAppError(loginWithOtp({ phone: '09124444444', code }), 'RATE_LIMITED')
    })

    it('rejects expired codes', async () => {
      const code = await getCode('09125555555')
      await t.db.update(otpCodes).set({ expiresAt: new Date(Date.now() - 1000) })
      await expectAppError(loginWithOtp({ phone: '09125555555', code }), 'VALIDATION_ERROR')
    })

    it('does not accept a login code for password reset', async () => {
      const user = await registerUser()
      const code = await getCode(user.phone, 'login')
      await expectAppError(resetPassword({ phone: user.phone, code, password: 'new-password-1' }), 'VALIDATION_ERROR')
    })
  })

  describe('passwords', () => {
    it('sets a password and logs in with it', async () => {
      const user = await registerUser()
      const { token } = await createSession(user.id)
      const session = await validateSessionToken(token)
      await changePassword(user.id, { newPassword: 'secret-pass-1' }, session!.id)

      const loggedIn = await loginWithPassword({ phone: user.phone, password: 'secret-pass-1' })
      expect(loggedIn.id).toBe(user.id)
      await expectAppError(loginWithPassword({ phone: user.phone, password: 'wrong-pass' }), 'UNAUTHORIZED')
    })

    it('requires the current password to change an existing one', async () => {
      const user = await registerUser()
      const { token } = await createSession(user.id)
      const sid = (await validateSessionToken(token))!.id
      await changePassword(user.id, { newPassword: 'secret-pass-1' }, sid)
      await expectAppError(changePassword(user.id, { newPassword: 'secret-pass-2' }, sid), 'VALIDATION_ERROR')
      await expectAppError(changePassword(user.id, { currentPassword: 'nope', newPassword: 'secret-pass-2' }, sid), 'VALIDATION_ERROR')
      await changePassword(user.id, { currentPassword: 'secret-pass-1', newPassword: 'secret-pass-2' }, sid)
    })

    it('rate-limits repeated failed logins for a phone', async () => {
      const phone = '09126666666'
      for (let i = 0; i < 5; i++) await expectAppError(loginWithPassword({ phone, password: 'x' }), 'UNAUTHORIZED')
      await expectAppError(loginWithPassword({ phone, password: 'x' }), 'RATE_LIMITED')
    })

    it('resets the password with a reset code and revokes all sessions', async () => {
      const user = await registerUser()
      await createSession(user.id)
      await createSession(user.id)

      const code = await getCode(user.phone, 'reset_password')
      await resetPassword({ phone: user.phone, code, password: 'brand-new-pass' })

      expect(await t.db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(0)
      expect((await loginWithPassword({ phone: user.phone, password: 'brand-new-pass' })).id).toBe(user.id)
    })
  })

  describe('sessions', () => {
    it('validates tokens, and signing out others keeps the current session', async () => {
      const user = await registerUser()
      const a = await createSession(user.id)
      const b = await createSession(user.id)
      const sessionA = await validateSessionToken(a.token)
      expect(sessionA?.userId).toBe(user.id)
      expect(await validateSessionToken('not-a-real-token')).toBeNull()

      await deleteUserSessions(user.id, sessionA!.id)
      expect(await validateSessionToken(a.token)).not.toBeNull()
      expect(await validateSessionToken(b.token)).toBeNull()
    })

    it('rejects and removes expired sessions', async () => {
      const user = await registerUser()
      const { token } = await createSession(user.id)
      await t.db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) })
      expect(await validateSessionToken(token)).toBeNull()
      expect(await t.db.select().from(sessions)).toHaveLength(0)
    })
  })

  describe('roles and permissions', () => {
    it('gives the admin every permission and plain users none', async () => {
      await ensureAdmin('09129999999')
      const admin = await t.db.query.users.findFirst({ where: (u, { eq }) => eq(u.phone, '09129999999') })
      const adminPerms = await getUserRolesAndPermissions(admin!.id)
      expect(adminPerms.roles.sort()).toEqual(['admin', 'user'])
      expect(adminPerms.permissions.sort()).toEqual([...ALL_PERMISSIONS].sort())

      const user = await registerUser()
      expect((await getUserRolesAndPermissions(user.id)).permissions).toEqual([])
    })

    it('is idempotent when synced repeatedly', async () => {
      await syncRolesAndPermissions()
      await syncRolesAndPermissions()
      await ensureAdmin('09129999999')
      await ensureAdmin('09129999999')
      const admin = await t.db.query.users.findFirst({ where: (u, { eq }) => eq(u.phone, '09129999999') })
      expect((await getUserRolesAndPermissions(admin!.id)).permissions).toHaveLength(ALL_PERMISSIONS.length)
    })
  })

  describe('addresses', () => {
    const address = {
      title: 'خانه',
      recipientName: 'سارا احمدی',
      recipientPhone: '09121234567',
      province: 'تهران',
      city: 'تهران',
      postalCode: '1234567890',
      addressLine: 'خیابان آزادی، کوچه یکم، پلاک ۱۰',
      isDefault: false,
    }

    it('makes the first address default and keeps exactly one default', async () => {
      const user = await registerUser()
      const first = await createAddress(user.id, address)
      expect(first.isDefault).toBe(true)

      const second = await createAddress(user.id, { ...address, title: 'محل کار', isDefault: true })
      const list = await listAddresses(user.id)
      expect(list.filter(a => a.isDefault).map(a => a.id)).toEqual([second.id])

      await deleteAddress(user.id, second.id)
      expect((await listAddresses(user.id))[0]).toMatchObject({ id: first.id, isDefault: true })
    })

    it("does not let a user read or change another user's address", async () => {
      const owner = await registerUser('09120000001')
      const other = await registerUser('09120000002')
      const a = await createAddress(owner.id, address)

      expect(await listAddresses(other.id)).toEqual([])
      await expectAppError(updateAddress(other.id, a.id, address), 'NOT_FOUND')
      await expectAppError(deleteAddress(other.id, a.id), 'NOT_FOUND')
      expect(await listAddresses(owner.id)).toHaveLength(1)
    })
  })
})
