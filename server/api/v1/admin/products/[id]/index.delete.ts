import { deleteProduct } from '~~/server/services/product'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'product.manage')
  await deleteProduct(parseUuidParam(event, 'id'))
  return ok(null)
})
