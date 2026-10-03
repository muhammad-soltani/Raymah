import { getCategoryTree } from '~~/server/services/category'

/** Published category tree. */
export default defineApiHandler(async () => ok(await getCategoryTree()))
