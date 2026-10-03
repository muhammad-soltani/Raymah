import { eq, inArray, notInArray } from 'drizzle-orm'
import type { Permission, SystemRole } from '#shared/utils/permissions'
import { PERMISSIONS, SYSTEM_ROLES } from '#shared/utils/permissions'
import { permissions, rolePermissions, roles, userRoles, users } from '../db/schema'
import { useAppContext } from '../utils/context'

/**
 * Makes the DB match the code: every permission exists, system roles exist,
 * and `admin` holds all permissions. Safe to run on every startup.
 */
export async function syncRolesAndPermissions() {
  const { db } = useAppContext()
  await db.transaction(async (tx) => {
    const entries = Object.entries(PERMISSIONS).map(([key, description]) => ({ key, description }))
    for (const entry of entries) {
      await tx.insert(permissions).values(entry)
        .onConflictDoUpdate({ target: permissions.key, set: { description: entry.description } })
    }
    await tx.delete(permissions).where(notInArray(permissions.key, entries.map(e => e.key)))

    for (const [key, def] of Object.entries(SYSTEM_ROLES)) {
      const [role] = await tx.insert(roles).values({ key, name: def.name, isSystem: true })
        .onConflictDoUpdate({ target: roles.key, set: { isSystem: true } })
        .returning({ id: roles.id })
      if (def.permissions.length) {
        await tx.insert(rolePermissions)
          .values(def.permissions.map(permissionKey => ({ roleId: role!.id, permissionKey })))
          .onConflictDoNothing()
      }
    }
  })
}

export async function assignRole(userId: string, roleKey: SystemRole | string) {
  const { db } = useAppContext()
  const role = await db.query.roles.findFirst({ where: eq(roles.key, roleKey) })
  if (!role) throw new Error(`Role not found: ${roleKey}`)
  await db.insert(userRoles).values({ userId, roleId: role.id }).onConflictDoNothing()
}

export async function getUserRolesAndPermissions(userId: string) {
  const { db } = useAppContext()
  const rows = await db.select({ roleId: roles.id, roleKey: roles.key })
    .from(userRoles).innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId))

  const roleKeys = rows.map(r => r.roleKey)
  if (rows.length === 0) return { roles: roleKeys, permissions: [] as Permission[] }

  const perms = await db.selectDistinct({ key: rolePermissions.permissionKey })
    .from(rolePermissions).where(inArray(rolePermissions.roleId, rows.map(r => r.roleId)))
  return { roles: roleKeys, permissions: perms.map(p => p.key as Permission) }
}

/** Ensures the configured phone has an account with the admin role (initial setup). */
export async function ensureAdmin(phone: string) {
  const { db } = useAppContext()
  const [user] = await db.insert(users).values({ phone, phoneVerifiedAt: new Date() })
    .onConflictDoUpdate({ target: users.phone, set: { status: 'active' } })
    .returning({ id: users.id })
  await assignRole(user!.id, 'user')
  await assignRole(user!.id, 'admin')
}
