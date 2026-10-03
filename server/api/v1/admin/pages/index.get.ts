import { listAdminPages } from '~~/server/services/page'

export default defineApiHandler(async (event) => {
  await requirePermission(event, 'blog.manage')
  return ok(await listAdminPages())
})
