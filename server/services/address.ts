import { and, asc, count, desc, eq } from 'drizzle-orm'
import type { AddressInput } from '#shared/schemas/auth'
import type { Address } from '#shared/types/auth'
import { addresses } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'

const MAX_ADDRESSES = 10

type AddressRow = typeof addresses.$inferSelect

function toAddress(row: AddressRow): Address {
  const { userId: _userId, createdAt: _c, updatedAt: _u, ...rest } = row
  return rest
}

// Every query is scoped by userId: users can only ever touch their own addresses.

export async function listAddresses(userId: string): Promise<Address[]> {
  const rows = await useAppContext().db.select().from(addresses)
    .where(eq(addresses.userId, userId))
    .orderBy(desc(addresses.isDefault), asc(addresses.createdAt))
  return rows.map(toAddress)
}

export async function createAddress(userId: string, input: AddressInput): Promise<Address> {
  const { db } = useAppContext()
  return db.transaction(async (tx) => {
    const [existing] = await tx.select({ n: count() }).from(addresses).where(eq(addresses.userId, userId))
    const n = existing?.n ?? 0
    if (n >= MAX_ADDRESSES) throw new AppError('CONFLICT', `حداکثر ${MAX_ADDRESSES} نشانی می‌توانید ثبت کنید.`)

    // The first address is always the default.
    const isDefault = input.isDefault || n === 0
    if (isDefault) await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId))
    const [row] = await tx.insert(addresses).values({ ...input, isDefault, userId }).returning()
    return toAddress(row!)
  })
}

export async function updateAddress(userId: string, id: string, input: AddressInput): Promise<Address> {
  const { db } = useAppContext()
  return db.transaction(async (tx) => {
    if (input.isDefault) await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId))
    const [row] = await tx.update(addresses).set(input)
      .where(and(eq(addresses.id, id), eq(addresses.userId, userId))).returning()
    if (!row) throw new AppError('NOT_FOUND')
    return toAddress(row)
  })
}

export async function deleteAddress(userId: string, id: string) {
  const { db } = useAppContext()
  await db.transaction(async (tx) => {
    const [deleted] = await tx.delete(addresses)
      .where(and(eq(addresses.id, id), eq(addresses.userId, userId))).returning()
    if (!deleted) throw new AppError('NOT_FOUND')

    // Promote another address if the default was removed.
    if (deleted.isDefault) {
      const [next] = await tx.select({ id: addresses.id }).from(addresses)
        .where(eq(addresses.userId, userId)).orderBy(asc(addresses.createdAt)).limit(1)
      if (next) await tx.update(addresses).set({ isDefault: true }).where(eq(addresses.id, next.id))
    }
  })
}
