import { getProductDetail } from '~~/server/services/catalog'

export default defineApiHandler(async (event) => {
  const product = await getProductDetail(decodeURIComponent(getRouterParam(event, 'slug') ?? ''))
  if (!product) throw new AppError('NOT_FOUND', 'محصول پیدا نشد.')
  return ok(product)
})
