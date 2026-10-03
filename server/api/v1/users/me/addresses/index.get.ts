import { listAddresses } from '~~/server/services/address'

export default defineApiHandler(async (event) => {
  const { user } = await requireAuth(event)
  return ok(await listAddresses(user.id))
})
