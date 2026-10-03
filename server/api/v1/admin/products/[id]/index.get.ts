import { getAdminProduct } from '~~/server/services/product'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'product.manage')
  return ok(await getAdminProduct(parseUuidParam(event, 'id')))
})
