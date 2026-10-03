import { markdownPreviewSchema } from '#shared/schemas/content'
import { renderMarkdown } from '~~/server/services/markdown'

/** Renders Markdown exactly as the storefront will show it (editor preview). */
export default defineApiHandler(async (event) => {
  await requirePermission(event, 'blog.manage')
  const { content } = await parseBody(event, markdownPreviewSchema)
  return ok({ html: renderMarkdown(content) })
})
