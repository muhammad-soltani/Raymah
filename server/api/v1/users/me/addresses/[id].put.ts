import { z } from 'zod'
import { addressSchema } from '#shared/schemas/auth'
import { updateAddress } from '~~/server/services/address'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const id = z.uuid().parse(getRouterParam(event, 'id'))
  const input = await parseBody(event, addressSchema)
  return ok(await updateAddress(user.id, id, input))
})
