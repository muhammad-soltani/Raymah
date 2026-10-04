import { cardReceiptSchema } from '#shared/schemas/commerce'
import { submitCardReceipt } from '~~/server/services/order'

/** Card-to-card: the customer reports their transfer; an admin confirms it. */
export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const input = await parseBody(event, cardReceiptSchema)
  return ok(await submitCardReceipt(user.id, parseUuidParam(event, 'id'), input))
})
