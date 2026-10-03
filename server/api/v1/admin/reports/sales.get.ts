import { reportRangeSchema } from '#shared/schemas/admin'
import { salesReport } from '~~/server/services/report'

/** Sales report for an inclusive range of Tehran calendar days (?from=YYYY-MM-DD&to=YYYY-MM-DD). */
export default defineApiHandler(async (event) => {
  await requirePermission(event, 'report.view')
  const { from, to } = parseQuery(event, reportRangeSchema)
  return ok(await salesReport(from, to))
})
