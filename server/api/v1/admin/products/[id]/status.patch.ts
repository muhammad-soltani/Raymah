import { productStatusSchema } from '#shared/schemas/catalog'
import { setProductStatus } from '~~/server/services/product'

/** Publish / unpublish / archive without resubmitting the whole product. */
export default defineApiHandler(async (event) => {
  await requirePermission(event, 'product.manage')
  const { status } = await parseBody(event, productStatusSchema)
  await setProductStatus(parseUuidParam(event, 'id'), status)
  return ok(null)
})
