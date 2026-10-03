/** Unknown API routes return the standard error shape instead of falling through to page rendering. */
export default defineApiHandler(() => {
  throw new AppError('NOT_FOUND')
})
