import { getCategoryPage } from '~~/server/services/category'

export default defineApiHandler(async (event) => {
  const category = await getCategoryPage(decodeURIComponent(getRouterParam(event, 'slug') ?? ''))
  if (!category) throw new AppError('NOT_FOUND', 'دسته‌بندی پیدا نشد.')
  return ok(category)
})
