import { listBlogCategories } from '~~/server/services/blog'

export default defineApiHandler(async () => ok(await listBlogCategories()))
