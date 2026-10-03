import { getUserOrder } from '~~/server/services/order'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  return ok(await getUserOrder(user.id, parseUuidParam(event, 'id')))
})
