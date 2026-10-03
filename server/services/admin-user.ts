import { and, count, desc, eq, ilike, inArray, ne, notInArray, or, sql } from 'drizzle-orm'
import type { AdminUserDetail, AdminUserRow } from '#shared/types/admin'
import { toEnglishDigits } from '#shared/utils/phone'
import { addresses, orders, roles, sessions, userRoles, users } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { listUserOrders } from './order'
import { deleteUserSessions } from './session'

type UserRow = typeof users.$inferSelect

async function rolesFor(userIds: string[]) {
  if (!userIds.length) return new Map<string, AdminUserRow['roles']>()
  const rows = await useAppContext().db.select({ userId: userRoles.userId, id: roles.id, key: roles.key, name: roles.name })
    .from(userRoles).innerJoin(roles, eq(userRoles.roleId, roles.id)).where(inArray(userRoles.userId, userIds))
  const map = new Map<string, AdminUserRow['roles']>()
  for (const r of rows) map.set(r.userId, [...(map.get(r.userId) ?? []), { id: r.id, key: r.key, name: r.name }])
  return map
}

function toRow(u: UserRow, userRolesList: AdminUserRow['roles'], orderCount: number): AdminUserRow {
  return {
    id: u.id,
    phone: u.phone,
    name: [u.firstName, u.lastName].filter(Boolean).join(' '),
    email: u.email,
    status: u.status,
    roles: userRolesList,
    orderCount,
    createdAt: u.createdAt.toISOString(),
  }
}

export async function listUsers(query: { q?: string, role?: string, status?: 'active' | 'blocked', page: number, perPage: number }) {
  const { db } = useAppContext()
  const q = query.q ? toEnglishDigits(query.q).trim() : ''
  const where = and(
    query.status ? eq(users.status, query.status) : undefined,
    q ? or(ilike(users.phone, `%${q}%`), ilike(users.firstName, `%${q}%`), ilike(users.lastName, `%${q}%`), ilike(users.email, `%${q}%`)) : undefined,
    query.role ? sql`exists (select 1 from ${userRoles} join ${roles} on ${roles.id} = ${userRoles.roleId} where ${userRoles.userId} = ${users.id} and ${roles.key} = ${query.role})` : undefined,
  )
  const [rows, [total]] = await Promise.all([
    db.select().from(users).where(where).orderBy(desc(users.createdAt)).limit(query.perPage).offset((query.page - 1) * query.perPage),
    db.select({ n: count() }).from(users).where(where),
  ])
  const ids = rows.map(r => r.id)
  const [roleMap, orderCounts] = await Promise.all([
    rolesFor(ids),
    ids.length ? db.select({ userId: orders.userId, n: count() }).from(orders).where(inArray(orders.userId, ids)).groupBy(orders.userId) : [],
  ])
  const data = rows.map(u => toRow(u, roleMap.get(u.id) ?? [], orderCounts.find(c => c.userId === u.id)?.n ?? 0))
  return { data, total: total?.n ?? 0 }
}

export async function getAdminUser(id: string): Promise<AdminUserDetail> {
  const { db } = useAppContext()
  const user = await db.query.users.findFirst({ where: eq(users.id, id) })
  if (!user) throw new AppError('NOT_FOUND', 'کاربر پیدا نشد.')
  const [roleMap, recent, [spent], [sessionCount], [addressCount]] = await Promise.all([
    rolesFor([id]),
    listUserOrders(id, 1, 5),
    db.select({ v: sql<number>`coalesce(sum(${orders.total}), 0)::bigint` }).from(orders).where(and(eq(orders.userId, id), eq(orders.paymentStatus, 'paid'))),
    db.select({ n: count() }).from(sessions).where(and(eq(sessions.userId, id), sql`${sessions.expiresAt} > now()`)),
    db.select({ n: count() }).from(addresses).where(eq(addresses.userId, id)),
  ])
  return {
    ...toRow(user, roleMap.get(id) ?? [], recent.total),
    phoneVerifiedAt: user.phoneVerifiedAt?.toISOString() ?? null,
    hasPassword: Boolean(user.passwordHash),
    totalSpent: Number(spent?.v ?? 0),
    activeSessions: sessionCount?.n ?? 0,
    recentOrders: recent.data,
    addressCount: addressCount?.n ?? 0,
  }
}

async function activeAdminCount(excludeUserId?: string) {
  const [row] = await useAppContext().db.select({ n: count() }).from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .innerJoin(users, eq(userRoles.userId, users.id))
    .where(and(eq(roles.key, 'admin'), eq(users.status, 'active'), excludeUserId ? ne(users.id, excludeUserId) : undefined))
  return row?.n ?? 0
}

/** Blocking signs the user out everywhere. Admins cannot block themselves or the last active admin. */
export async function setUserStatus(id: string, status: 'active' | 'blocked', actorId: string) {
  const { db } = useAppContext()
  if (status === 'blocked') {
    if (id === actorId) throw new AppError('CONFLICT', 'نمی‌توانید حساب خودتان را مسدود کنید.')
    const isAdmin = (await rolesFor([id])).get(id)?.some(r => r.key === 'admin')
    if (isAdmin && await activeAdminCount(id) === 0) throw new AppError('CONFLICT', 'حداقل یک مدیر فعال باید باقی بماند.')
  }
  const updated = await db.update(users).set({ status }).where(eq(users.id, id)).returning({ id: users.id })
  if (!updated.length) throw new AppError('NOT_FOUND', 'کاربر پیدا نشد.')
  if (status === 'blocked') await deleteUserSessions(id)
}

/**
 * Replaces the user's roles. Everyone keeps the base `user` role; an admin cannot remove
 * their own admin role, and the last active admin cannot be demoted.
 */
export async function setUserRoles(id: string, roleIds: number[], actorId: string) {
  const { db } = useAppContext()
  const user = await db.query.users.findFirst({ where: eq(users.id, id) })
  if (!user) throw new AppError('NOT_FOUND', 'کاربر پیدا نشد.')

  const all = await db.select().from(roles)
  const wanted = new Set(roleIds)
  if ([...wanted].some(rid => !all.some(r => r.id === rid))) throw new AppError('VALIDATION_ERROR', 'نقش نامعتبر است.')
  const userRole = all.find(r => r.key === 'user')!
  const adminRole = all.find(r => r.key === 'admin')!
  wanted.add(userRole.id)

  const wasAdmin = (await rolesFor([id])).get(id)?.some(r => r.key === 'admin') ?? false
  if (wasAdmin && !wanted.has(adminRole.id)) {
    if (id === actorId) throw new AppError('CONFLICT', 'نمی‌توانید نقش مدیر را از حساب خودتان بردارید.')
    if (await activeAdminCount(id) === 0) throw new AppError('CONFLICT', 'حداقل یک مدیر فعال باید باقی بماند.')
  }

  await db.transaction(async (tx) => {
    await tx.delete(userRoles).where(and(eq(userRoles.userId, id), notInArray(userRoles.roleId, [...wanted])))
    await tx.insert(userRoles).values([...wanted].map(roleId => ({ userId: id, roleId }))).onConflictDoNothing()
  })
}

export async function revokeUserSessions(id: string) {
  await deleteUserSessions(id)
}
