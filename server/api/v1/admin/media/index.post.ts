import { UPLOAD_POLICY, uploadImage } from '~~/server/services/media'

const MAX_FILES = 10

/** Multipart upload: one or more `file` fields. Each is validated and processed independently. */
export default defineApiHandler(async (event) => {
  const { user } = await requirePermission(event, 'media.manage')

  // Reject oversized requests before buffering them.
  const length = Number(getRequestHeader(event, 'content-length') ?? 0)
  if (length > UPLOAD_POLICY.maxBytes * MAX_FILES + 1024 * 1024) {
    throw new AppError('UPLOAD_FAILED', 'حجم درخواست بیش از حد مجاز است.')
  }

  const parts = (await readMultipartFormData(event) ?? []).filter(p => p.name === 'file' && p.filename)
  if (!parts.length) throw new AppError('UPLOAD_FAILED', 'فایلی انتخاب نشده است.')
  if (parts.length > MAX_FILES) throw new AppError('UPLOAD_FAILED', `حداکثر ${MAX_FILES} فایل در هر بار مجاز است.`)

  const results = []
  for (const part of parts) {
    try {
      const media = await uploadImage({ data: part.data, filename: part.filename!, contentType: part.type }, user.id)
      results.push({ ok: true as const, filename: part.filename!, media })
    } catch (error) {
      if (!(error instanceof AppError)) throw error
      results.push({ ok: false as const, filename: part.filename!, error: error.message })
    }
  }
  setResponseStatus(event, results.some(r => r.ok) ? 201 : 400)
  return ok(results)
})
