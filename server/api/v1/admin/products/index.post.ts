import { productInputSchema } from '#shared/schemas/catalog'
import { getAdminProduct, saveProduct } from '~~/server/services/product'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'product.manage')
  const input = await parseBody(event, productInputSchema)
  const id = await saveProduct(null, input)
  setResponseStatus(event, 201)
  return ok(await getAdminProduct(id))
})
