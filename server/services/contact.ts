import { and, count, desc, eq, gt } from 'drizzle-orm'
import type { ContactInput } from '#shared/schemas/content'
import type { ContactMessage } from '#shared/types/content'
import { contactMessages } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'

const MAX_PER_IP_PER_HOUR = 5

type Row = typeof contactMessages.$inferSelect
const toMessage = (r: Row): ContactMessage => ({
  id: r.id, name: r.name, phone: r.phone, email: r.email, subject: r.subject, message: r.message,
  status: r.status, createdAt: r.createdAt.toISOString(),
})

/**
 * Stores a contact-form message. Bots that fill the hidden honeypot field get a normal-looking
 * success response but nothing is stored.
 */
export async function submitContactMessage(input: ContactInput, meta: { ip: string | null, userId: string | null }) {
  if (input.website) return
  const { db } = useAppContext()
  if (meta.ip) {
    const [row] = await db.select({ n: count() }).from(contactMessages)
      .where(and(eq(contactMessages.ip, meta.ip), gt(contactMessages.createdAt, new Date(Date.now() - 3_600_000))))
    if ((row?.n ?? 0) >= MAX_PER_IP_PER_HOUR) throw new AppError('RATE_LIMITED', 'پیام‌های زیادی ارسال کرده‌اید. لطفاً کمی بعد دوباره تلاش کنید.')
  }
  await db.insert(contactMessages).values({
    name: input.name, phone: input.phone, email: input.email, subject: input.subject, message: input.message,
    ip: meta.ip, userId: meta.userId,
  })
}

export async function listContactMessages(query: { status?: Row['status'], page: number, perPage: number }) {
  const { db } = useAppContext()
  const where = query.status ? eq(contactMessages.status, query.status) : undefined
  const [rows, [total]] = await Promise.all([
    db.select().from(contactMessages).where(where).orderBy(desc(contactMessages.createdAt)).limit(query.perPage).offset((query.page - 1) * query.perPage),
    db.select({ n: count() }).from(contactMessages).where(where),
  ])
  return { data: rows.map(toMessage), total: total?.n ?? 0 }
}

export async function setContactStatus(id: string, status: Row['status']) {
  const [row] = await useAppContext().db.update(contactMessages).set({ status }).where(eq(contactMessages.id, id)).returning()
  if (!row) throw new AppError('NOT_FOUND')
  return toMessage(row)
}

export async function deleteContactMessage(id: string) {
  const deleted = await useAppContext().db.delete(contactMessages).where(eq(contactMessages.id, id)).returning({ id: contactMessages.id })
  if (!deleted.length) throw new AppError('NOT_FOUND')
}

export async function newContactCount() {
  const [row] = await useAppContext().db.select({ n: count() }).from(contactMessages).where(eq(contactMessages.status, 'new'))
  return row?.n ?? 0
}
