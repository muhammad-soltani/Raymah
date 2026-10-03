import { and, asc, eq, inArray, notInArray } from 'drizzle-orm'
import type { AttributeInput } from '#shared/schemas/catalog'
import type { AdminAttribute } from '#shared/types/catalog'
import { slugify } from '#shared/utils/text'
import { attributes, attributeValues } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'
import { isForeignKeyViolation, isUniqueViolation } from '../utils/db-errors'

type Tx = Parameters<Parameters<ReturnType<typeof useAppContext>['db']['transaction']>[0]>[0]

export async function listAttributes(): Promise<AdminAttribute[]> {
  const { db } = useAppContext()
  const [attrs, values] = await Promise.all([
    db.select().from(attributes).orderBy(asc(attributes.sortOrder), asc(attributes.id)),
    db.select().from(attributeValues).orderBy(asc(attributeValues.sortOrder), asc(attributeValues.id)),
  ])
  return attrs.map(a => ({
    id: a.id,
    name: a.name,
    slug: a.slug,
    isFilterable: a.isFilterable,
    values: values.filter(v => v.attributeId === a.id)
      .map(v => ({ id: v.id, value: v.value, slug: v.slug, colorHex: v.colorHex })),
  }))
}

function assertUniqueValues(input: AttributeInput) {
  const slugs = input.values.map(v => slugify(v.value))
  if (new Set(slugs).size !== slugs.length) {
    throw new AppError('VALIDATION_ERROR', 'مقدارهای تکراری وارد شده است.', { values: 'مقدارهای تکراری وارد شده است.' })
  }
}

async function syncValues(tx: Tx, attributeId: number, input: AttributeInput) {
  const keepIds = input.values.filter(v => v.id).map(v => v.id!)
  // Removing a value that a product still uses fails on the FK (mapped to CONFLICT below).
  await tx.delete(attributeValues).where(keepIds.length
    ? and(eq(attributeValues.attributeId, attributeId), notInArray(attributeValues.id, keepIds))
    : eq(attributeValues.attributeId, attributeId))

  for (const [sortOrder, v] of input.values.entries()) {
    const fields = { value: v.value, slug: slugify(v.value), colorHex: v.colorHex, sortOrder }
    if (v.id) {
      const updated = await tx.update(attributeValues).set(fields)
        .where(and(eq(attributeValues.id, v.id), eq(attributeValues.attributeId, attributeId)))
        .returning({ id: attributeValues.id })
      if (!updated.length) throw new AppError('VALIDATION_ERROR', 'مقدار ویژگی پیدا نشد.')
    } else {
      await tx.insert(attributeValues).values({ ...fields, attributeId })
    }
  }
}

function mapWriteError(error: unknown): never {
  if (isUniqueViolation(error)) throw new AppError('CONFLICT', 'نامک یا مقدار تکراری است.', { slug: 'این نامک قبلاً استفاده شده است.' })
  if (isForeignKeyViolation(error)) throw new AppError('CONFLICT', 'برخی مقدارها در محصولات استفاده شده‌اند و قابل حذف نیستند.')
  throw error
}

export async function createAttribute(input: AttributeInput) {
  assertUniqueValues(input)
  const { db } = useAppContext()
  try {
    return await db.transaction(async (tx) => {
      const [attr] = await tx.insert(attributes)
        .values({ name: input.name, slug: input.slug || slugify(input.name), isFilterable: input.isFilterable })
        .returning()
      await syncValues(tx, attr!.id, input)
      return attr!
    })
  } catch (error) {
    mapWriteError(error)
  }
}

export async function updateAttribute(id: number, input: AttributeInput) {
  assertUniqueValues(input)
  const { db } = useAppContext()
  try {
    return await db.transaction(async (tx) => {
      const [attr] = await tx.update(attributes)
        .set({ name: input.name, slug: input.slug || slugify(input.name), isFilterable: input.isFilterable })
        .where(eq(attributes.id, id)).returning()
      if (!attr) throw new AppError('NOT_FOUND')
      await syncValues(tx, id, input)
      return attr
    })
  } catch (error) {
    mapWriteError(error)
  }
}

export async function deleteAttribute(id: number) {
  try {
    const deleted = await useAppContext().db.delete(attributes).where(eq(attributes.id, id)).returning({ id: attributes.id })
    if (!deleted.length) throw new AppError('NOT_FOUND')
  } catch (error) {
    mapWriteError(error)
  }
}

/** Throws unless every id exists. Returns value → attribute mapping. */
export async function resolveAttributeValues(ids: number[]) {
  if (!ids.length) return new Map<number, number>()
  const rows = await useAppContext().db.select({ id: attributeValues.id, attributeId: attributeValues.attributeId })
    .from(attributeValues).where(inArray(attributeValues.id, ids))
  if (rows.length !== new Set(ids).size) throw new AppError('VALIDATION_ERROR', 'برخی مقدارهای ویژگی پیدا نشدند.')
  return new Map(rows.map(r => [r.id, r.attributeId]))
}
