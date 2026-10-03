import { and, count, eq, gt, lt } from 'drizzle-orm'
import { rateLimitEvents } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'

/** Throws RATE_LIMITED when `key` already has `max` events within the window. */
export async function assertWithinLimit(key: string, max: number, windowMs: number) {
  const { db } = useAppContext()
  const since = new Date(Date.now() - windowMs)
  const [row] = await db.select({ n: count() }).from(rateLimitEvents)
    .where(and(eq(rateLimitEvents.key, key), gt(rateLimitEvents.createdAt, since)))
  if ((row?.n ?? 0) >= max) throw new AppError('RATE_LIMITED')
}

export async function recordEvent(key: string) {
  await useAppContext().db.insert(rateLimitEvents).values({ key })
}

export async function clearEvents(key: string) {
  await useAppContext().db.delete(rateLimitEvents).where(eq(rateLimitEvents.key, key))
}

/** Removes events older than a day; called from the maintenance task. */
export async function pruneEvents() {
  await useAppContext().db.delete(rateLimitEvents).where(lt(rateLimitEvents.createdAt, new Date(Date.now() - 86_400_000)))
}
