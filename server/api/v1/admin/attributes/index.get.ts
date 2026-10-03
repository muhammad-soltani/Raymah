import { listAttributes } from '~~/server/services/attribute'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'product.manage')
  return ok(await listAttributes())
})
