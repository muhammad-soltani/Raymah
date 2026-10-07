import { discountListQuerySchema } from '#shared/schemas/admin'
import { listDiscountCodes } from '~~/server/services/discount'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'discount.manage')
  const query = parseQuery(event, discountListQuerySchema)
  const { data, total } = await listDiscountCodes(query)
  return paginated(data, { page: query.page, perPage: query.perPage, total })
})
