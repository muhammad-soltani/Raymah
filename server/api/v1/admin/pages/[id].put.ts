import { pageInputSchema } from '#shared/schemas/content'
import { saveAdminPage } from '~~/server/services/page'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'blog.manage')
  const input = await parseBody(event, pageInputSchema)
  return ok(await saveAdminPage(parseIntParam(event, 'id'), input))
})
