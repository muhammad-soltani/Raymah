import { cardReviewSchema } from '#shared/schemas/commerce'
import { reviewCardPayment } from '~~/server/services/order'

/** Approve (order becomes paid) or reject (customer may resend) a card-to-card transfer. */
export default defineApiHandler(async (event) => {
  const { user } = await requirePermission(event, 'order.manage')
  const input = await parseBody(event, cardReviewSchema)
  return ok(await reviewCardPayment(user.id, parseUuidParam(event, 'id'), input))
})
