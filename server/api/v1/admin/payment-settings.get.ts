import { getAdminPaymentSettings } from '~~/server/services/payment-settings'

/** Payment methods with their on/off state and setup status, plus the card-to-card account. */
export default defineApiHandler(async (event) => {
  await requirePermission(event, 'settings.manage')
  return ok(await getAdminPaymentSettings())
})
