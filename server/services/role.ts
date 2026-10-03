import { asc, count, eq } from 'drizzle-orm'
import { randomBytes } from 'node:crypto'
import type { RoleInput } from '#shared/schemas/admin'
import type { AdminRole } from '#shared/types/admin'
import type { Permission } from '#shared/utils/permissions'
import { rolePermissions, roles, userRoles } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'

export async function listRoles(): Promise<AdminRole[]> {
  const { db } = useAppContext()
  const [rows, perms, counts] = await Promise.all([
    db.select().from(roles).orderBy(asc(roles.id)),
    db.select().from(rolePermissions),
    db.select({ roleId: userRoles.roleId, n: count() }).from(userRoles).groupBy(userRoles.roleId),
  ])
  return rows.map(r => ({
    id: r.id,
    key: r.key,
    name: r.name,
    isSystem: r.isSystem,
    permissions: perms.filter(p => p.roleId === r.id).map(p => p.permissionKey as Permission),
    userCount: counts.find(c => c.roleId === r.id)?.n ?? 0,
  }))
}

/** System roles (user, admin) are defined in code and cannot be edited here. */
export async function saveRole(id: number | null, input: RoleInput) {
  const { db } = useAppContext()
  return db.transaction(async (tx) => {
    let roleId = id
    if (id === null) {
      const [row] = await tx.insert(roles).values({ name: input.name, key: `custom-${randomBytes(4).toString('hex')}` }).returning({ id: roles.id })
      roleId = row!.id
    } else {
      const existing = await tx.query.roles.findFirst({ where: eq(roles.id, id) })
      if (!existing) throw new AppError('NOT_FOUND')
      if (existing.isSystem) throw new AppError('CONFLICT', 'نقش‌های پیش‌فرض قابل ویرایش نیستند.')
      await tx.update(roles).set({ name: input.name }).where(eq(roles.id, id))
    }
    await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId!))
    const unique = [...new Set(input.permissions)]
    if (unique.length) await tx.insert(rolePermissions).values(unique.map(permissionKey => ({ roleId: roleId!, permissionKey })))
    return roleId!
  })
}

export async function deleteRole(id: number) {
  const { db } = useAppContext()
  const existing = await db.query.roles.findFirst({ where: eq(roles.id, id) })
  if (!existing) throw new AppError('NOT_FOUND')
  if (existing.isSystem) throw new AppError('CONFLICT', 'نقش‌های پیش‌فرض قابل حذف نیستند.')
  await db.delete(roles).where(eq(roles.id, id))
}
