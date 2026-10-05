import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { normalizeIranianMobile } from '#shared/utils/phone'
import { scheduledDigikalaSync } from '../services/digikala'
import { expireStaleOrders } from '../services/order'
import { pruneOtpCodes } from '../services/otp'
import { pruneEvents } from '../services/rate-limit'
import { ensureAdmin, syncRolesAndPermissions } from '../services/rbac'
import { pruneExpiredSessions } from '../services/session'

const MAINTENANCE_INTERVAL_MS = 6 * 3_600_000
const ORDER_EXPIRY_INTERVAL_MS = 60_000
const DIGIKALA_SYNC_INTERVAL_MS = 10 * 60_000

/**
 * Startup: apply migrations (disable with NUXT_RUN_MIGRATIONS=false), sync roles/permissions
 * from code, ensure the initial admin (NUXT_ADMIN_PHONE), and schedule cleanup of stale auth rows.
 */
export default defineNitroPlugin(async (nitroApp) => {
  const config = useRuntimeConfig()
  if (!config.databaseUrl) return

  if (process.env.NODE_ENV === 'production' && config.smsProvider === 'console') {
    console.warn('[sms] console SMS provider is active in production — OTP codes are only logged')
  }

  try {
    // Fail fast on bad configuration (secret, SMS/payment providers) instead of on first request.
    useAppContext()

    if (config.runMigrations) {
      await migrate(useDb(), { migrationsFolder: config.migrationsDir })
      console.info('[db] migrations applied')
    }
    await syncRolesAndPermissions()

    if (config.adminPhone) {
      const phone = normalizeIranianMobile(config.adminPhone)
      if (phone) await ensureAdmin(phone)
      else console.error('[auth] NUXT_ADMIN_PHONE is not a valid mobile number')
    }
  } catch (error) {
    console.error('[startup] failed:', error instanceof Error ? error.message : error)
    // Exit so Docker restarts the container and the problem is visible, rather than serving errors.
    process.exit(1)
  }

  const timer = setInterval(() => {
    Promise.all([pruneExpiredSessions(), pruneOtpCodes(), pruneEvents()])
      .catch(error => console.error('[maintenance] cleanup failed', error))
  }, MAINTENANCE_INTERVAL_MS)
  timer.unref()

  // Unpaid orders past their reservation window give their stock back.
  const expiryTimer = setInterval(() => {
    expireStaleOrders()
      .then(n => n && console.info(`[orders] expired ${n} unpaid order(s)`))
      .catch(error => console.error('[orders] expiry failed', error))
  }, ORDER_EXPIRY_INTERVAL_MS)
  expiryTimer.unref()

  // Price/stock to Digikala, when switched on in Admin → یکپارچه‌سازی.
  const digikalaTimer = setInterval(() => {
    scheduledDigikalaSync()
      .then(r => r && (r.changes.length || r.errors.length) && console.info(`[digikala] ${r.changes.length} change(s), ${r.errors.length} error(s)`))
      .catch(error => console.error('[digikala] sync failed', error))
  }, DIGIKALA_SYNC_INTERVAL_MS)
  digikalaTimer.unref()

  nitroApp.hooks.hook('close', async () => {
    clearInterval(timer)
    clearInterval(expiryTimer)
    clearInterval(digikalaTimer)
    await closeDb()
  })
})
