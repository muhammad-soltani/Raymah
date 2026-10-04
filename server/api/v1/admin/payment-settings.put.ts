import { paymentSettingsSchema } from '#shared/schemas/admin'
import { savePaymentSettings } from '~~/server/services/payment-settings'

/** Switches payment methods on or off and saves the card-to-card account; applies to new checkouts. */
export default defineApiHandler(async (event) => {
  await requirePermission(event, 'settings.manage')
  const input = await parseBody(event, paymentSettingsSchema)
  return ok(await savePaymentSettings(input))
})
