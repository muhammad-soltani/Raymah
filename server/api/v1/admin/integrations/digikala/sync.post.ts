import { z } from 'zod'
import { syncDigikala } from '~~/server/services/digikala'

/** Preview ({ dryRun: true }) or push price/stock changes to Digikala now. */
export default defineApiHandler(async (event) => {
  await requirePermission(event, 'settings.manage')
  const { dryRun } = await parseBody(event, z.object({ dryRun: z.boolean() }))
  return ok(await syncDigikala({ dryRun }))
})
