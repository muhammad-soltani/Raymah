import { z } from 'zod'
import { deleteAddress } from '~~/server/services/address'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const id = z.uuid().parse(getRouterParam(event, 'id'))
  await deleteAddress(user.id, id)
  return ok(null)
})
