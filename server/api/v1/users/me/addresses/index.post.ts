import { addressSchema } from '#shared/schemas/auth'
import { createAddress } from '~~/server/services/address'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  const input = await parseBody(event, addressSchema)
  setResponseStatus(event, 201)
  return ok(await createAddress(user.id, input))
})
