import { productInputSchema } from '#shared/schemas/catalog'
import { getAdminProduct, saveProduct } from '~~/server/services/product'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'product.manage')
  const id = parseUuidParam(event, 'id')
  const input = await parseBody(event, productInputSchema)
  await saveProduct(id, input)
  return ok(await getAdminProduct(id))
})
