import { deleteDiscountCode } from '~~/server/services/discount'

/** Deletes an unused code; used codes must be switched off instead. */
export default defineApiHandler(async (event) => {
  await requirePermission(event, 'discount.manage')
  await deleteDiscountCode(parseIntParam(event, 'id'))
  return ok(null)
})
