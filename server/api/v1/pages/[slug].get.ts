import { getPublishedPage } from '~~/server/services/page'

export default defineApiHandler(async (event) => {
  const page = await getPublishedPage(decodeURIComponent(getRouterParam(event, 'slug') ?? ''))
  if (!page) throw new AppError('NOT_FOUND', 'صفحه پیدا نشد.')
  return ok(page)
})
