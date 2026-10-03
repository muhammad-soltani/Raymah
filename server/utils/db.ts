import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from '../db/schema'

export type Database = PostgresJsDatabase<typeof schema>

let client: postgres.Sql | undefined
let db: Database | undefined

/** Shared database connection, created lazily on first use. */
export function useDb(): Database {
  if (!db) {
    const { databaseUrl } = useRuntimeConfig()
    if (!databaseUrl) throw new Error('NUXT_DATABASE_URL is not set')
    client = postgres(databaseUrl, { max: 10, onnotice: () => {} })
    db = drizzle(client, { schema })
  }
  return db
}

export async function closeDb() {
  await client?.end()
  client = undefined
  db = undefined
}

export { schema }
