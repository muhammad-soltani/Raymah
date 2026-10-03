import { sql } from 'drizzle-orm'

/** Liveness + database check, used by the Docker healthcheck. */
export default defineApiHandler(async () => {
  await useDb().execute(sql`select 1`)
  return ok({ status: 'ok' })
})
