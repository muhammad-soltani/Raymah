import { STORAGE_KEY_PATTERN } from '~~/server/providers/storage'

/** Serves stored images. File names are random and never change, so they are cached forever. */
export default defineEventHandler(async (event) => {
  const key = getRouterParam(event, 'key') ?? ''
  if (!STORAGE_KEY_PATTERN.test(key)) throw createError({ statusCode: 404 })

  const data = await useAppContext().storage.get(key)
  if (!data) throw createError({ statusCode: 404 })

  setResponseHeaders(event, {
    'Content-Type': 'image/webp',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  })
  return data
})
