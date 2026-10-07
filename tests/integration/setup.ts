import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import * as schema from '../../server/db/schema'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SmsProvider } from '../../server/providers/sms'
import { createLocalStorage } from '../../server/providers/storage/local'
import type { PaymentGateway } from '../../server/providers/payment'
import { createFakeGateway } from '../../server/providers/payment/fake'
import { setAppContext } from '../../server/utils/context'
import { invalidateStoreConfig } from '../../server/utils/store-config'

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

/** SMS provider that records codes and notifications so tests can read them. */
export function createRecordingSms() {
  const sent: { phone: string, code: string }[] = []
  const messages: { phone: string, template: string, args: string[], text: string }[] = []
  const sms: SmsProvider = {
    name: 'test',
    async send(phone, { template, args, text }) {
      if (template === 'otp') sent.push({ phone, code: args[0]! })
      else messages.push({ phone, template, args, text })
    },
  }
  return { sms, sent, messages, lastCode: (phone: string) => sent.findLast(s => s.phone === phone)?.code }
}

/** Creates the test database if needed, migrates it, and installs the app context. */
export async function setupTestDb() {
  if (!TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL is not set')

  const url = new URL(TEST_DATABASE_URL)
  const dbName = url.pathname.slice(1)
  const admin = postgres({ host: url.hostname, port: Number(url.port || 5432), user: url.username, password: decodeURIComponent(url.password), database: 'postgres', max: 1, onnotice: () => {} })
  const [exists] = await admin`select 1 from pg_database where datname = ${dbName}`
  if (!exists) await admin.unsafe(`create database "${dbName}"`)
  await admin.end()

  const client = postgres(TEST_DATABASE_URL, { max: 5, onnotice: () => {} })
  const db = drizzle(client, { schema })
  await migrate(db, { migrationsFolder: './server/db/migrations' })

  const recorder = createRecordingSms()
  const uploadDir = mkdtempSync(join(tmpdir(), 'raymah-test-'))
  const payment = createFakeGateway('http://localhost:8200')
  const gateways = new Map<string, PaymentGateway>([['fake', payment]])
  // Tests set these per case (e.g. a generated Torob key pair).
  const integrations: { torobPublicKey: string, digikalaApiToken: string, digikalaBaseUrl?: string } = { torobPublicKey: '', digikalaApiToken: '' }
  setAppContext({ db, sms: recorder.sms, storage: createLocalStorage(uploadDir), gateways, appUrl: 'http://localhost:8200', authSecret: 'test-secret-that-is-at-least-32-characters', integrations })

  async function reset() {
    await db.execute(sql`truncate users, sessions, otp_codes, rate_limit_events, addresses, orders, carts, reviews, blog_posts, blog_categories, contact_messages, products, categories, attributes, tags, media, discount_codes restart identity cascade`)
    await db.execute(sql`delete from pages where slug <> 'about'`)
    await db.execute(sql`delete from settings`)
    await db.execute(sql`delete from roles where is_system = false`)
    invalidateStoreConfig()
    recorder.sent.length = 0
    recorder.messages.length = 0
  }

  async function close() {
    setAppContext(undefined)
    await client.end()
    rmSync(uploadDir, { recursive: true, force: true })
  }

  return { db, recorder, uploadDir, payment, gateways, integrations, reset, close }
}
