import { randomUUID } from 'node:crypto'
import { count, desc, eq, ilike, inArray, or } from 'drizzle-orm'
import sharp, { type Metadata } from 'sharp'
import type { AdminMedia, MediaAsset, MediaSizeName } from '#shared/types/catalog'
import { media, productImages, type StoredSize } from '../db/schema'
import { AppError } from '../utils/api'
import { useAppContext } from '../utils/context'

export const UPLOAD_POLICY = {
  maxBytes: 10 * 1024 * 1024,
  maxDimension: 8000,
  extensions: ['jpg', 'jpeg', 'png', 'webp'],
  mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
} as const

/** Longest edge per generated size. */
const SIZES: Record<MediaSizeName, number> = { thumb: 320, card: 720, large: 1600 }

type MediaRow = typeof media.$inferSelect

/** Detects the real file type from its first bytes; the extension and Content-Type can lie. */
export function sniffImageType(buf: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'jpeg'
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'png'
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  return null
}

function sanitizeName(name: string) {
  // eslint-disable-next-line no-control-regex
  const base = name.split(/[\\/]/).pop()!.replace(/[\u0000-\u001F\u007F]/g, '').trim()
  return base.slice(0, 200) || 'image'
}

function uploadError(message: string): AppError {
  return new AppError('UPLOAD_FAILED', message)
}

export function toMediaAsset(row: Pick<MediaRow, 'id' | 'alt' | 'width' | 'height' | 'sizes'>, altOverride?: string | null): MediaAsset {
  const { storage } = useAppContext()
  const size = (s: StoredSize) => ({ url: storage.url(s.key), width: s.width, height: s.height })
  return {
    id: row.id,
    alt: altOverride ?? row.alt,
    width: row.width,
    height: row.height,
    sizes: { thumb: size(row.sizes.thumb), card: size(row.sizes.card), large: size(row.sizes.large) },
  }
}

export interface UploadInput {
  data: Buffer
  filename: string
  contentType?: string
  alt?: string | null
}

/** Validates an uploaded image, stores WebP renditions, and records it in the media library. */
export async function uploadImage(input: UploadInput, uploadedBy: string | null): Promise<MediaAsset> {
  const { db, storage } = useAppContext()
  const { data } = input

  if (data.length === 0) throw uploadError('فایل خالی است.')
  if (data.length > UPLOAD_POLICY.maxBytes) throw uploadError('حجم فایل نباید بیشتر از ۱۰ مگابایت باشد.')

  const ext = input.filename.split('.').pop()?.toLowerCase() ?? ''
  if (!(UPLOAD_POLICY.extensions as readonly string[]).includes(ext)) throw uploadError('فقط تصاویر JPG، PNG و WebP مجاز است.')
  if (input.contentType && !(UPLOAD_POLICY.mimeTypes as readonly string[]).includes(input.contentType)) {
    throw uploadError('فقط تصاویر JPG، PNG و WebP مجاز است.')
  }

  const sniffed = sniffImageType(data)
  const extType = ext === 'jpg' ? 'jpeg' : ext
  if (!sniffed || sniffed !== extType) throw uploadError('محتوای فایل با پسوند آن مطابقت ندارد.')

  let meta: Metadata
  try {
    meta = await sharp(data, { limitInputPixels: 50_000_000 }).metadata()
  } catch {
    throw uploadError('فایل تصویر معتبر نیست یا آسیب دیده است.')
  }
  if (meta.format !== sniffed || !meta.width || !meta.height) throw uploadError('فایل تصویر معتبر نیست.')
  if (meta.width > UPLOAD_POLICY.maxDimension || meta.height > UPLOAD_POLICY.maxDimension) {
    throw uploadError('ابعاد تصویر بیش از حد بزرگ است.')
  }

  const id = randomUUID()
  const sizes = {} as Record<MediaSizeName, StoredSize>
  const written: string[] = []
  try {
    for (const [name, edge] of Object.entries(SIZES) as [MediaSizeName, number][]) {
      // rotate() applies EXIF orientation; sharp drops all metadata (GPS etc.) by default.
      const { data: out, info } = await sharp(data, { limitInputPixels: 50_000_000 })
        .rotate()
        .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: name === 'thumb' ? 75 : 82 })
        .toBuffer({ resolveWithObject: true })
      const key = `${id.slice(0, 2)}/${id}-${name}.webp`
      await storage.put(key, out, 'image/webp')
      written.push(key)
      sizes[name] = { key, width: info.width, height: info.height }
    }

    const [row] = await db.insert(media).values({
      id,
      originalName: sanitizeName(input.filename),
      mimeType: `image/${sniffed}`,
      bytes: data.length,
      width: sizes.large.width,
      height: sizes.large.height,
      sizes,
      alt: input.alt?.trim() || null,
      uploadedBy,
    }).returning()
    return toMediaAsset(row!)
  } catch (error) {
    await Promise.all(written.map(key => storage.delete(key).catch(() => {})))
    if (error instanceof AppError) throw error
    console.error('[media] processing failed', error)
    throw uploadError('پردازش تصویر ناموفق بود.')
  }
}

export async function listMedia(query: { q?: string, page: number, perPage: number }) {
  const { db } = useAppContext()
  const where = query.q ? or(ilike(media.originalName, `%${query.q}%`), ilike(media.alt, `%${query.q}%`)) : undefined
  const [rows, [total]] = await Promise.all([
    db.select().from(media).where(where).orderBy(desc(media.createdAt))
      .limit(query.perPage).offset((query.page - 1) * query.perPage),
    db.select({ n: count() }).from(media).where(where),
  ])

  const usage = rows.length
    ? await db.select({ mediaId: productImages.mediaId, n: count() }).from(productImages)
        .where(inArray(productImages.mediaId, rows.map(r => r.id))).groupBy(productImages.mediaId)
    : []
  const usageById = new Map(usage.map(u => [u.mediaId, u.n]))

  const data: AdminMedia[] = rows.map(row => ({
    ...toMediaAsset(row),
    originalName: row.originalName,
    bytes: row.bytes,
    createdAt: row.createdAt.toISOString(),
    usageCount: usageById.get(row.id) ?? 0,
  }))
  return { data, total: total?.n ?? 0 }
}

export async function updateMediaAlt(id: string, alt: string | null) {
  const [row] = await useAppContext().db.update(media).set({ alt }).where(eq(media.id, id)).returning()
  if (!row) throw new AppError('NOT_FOUND')
  return toMediaAsset(row)
}

/** Deletes an image unless a product still uses it. Category images are unlinked automatically. */
export async function deleteMedia(id: string) {
  const { db, storage } = useAppContext()
  const [used] = await db.select({ n: count() }).from(productImages).where(eq(productImages.mediaId, id))
  if ((used?.n ?? 0) > 0) throw new AppError('CONFLICT', 'این تصویر در محصولات استفاده شده است. ابتدا آن را از محصولات حذف کنید.')

  const [row] = await db.delete(media).where(eq(media.id, id)).returning()
  if (!row) throw new AppError('NOT_FOUND')
  await Promise.all(Object.values(row.sizes).map(s => storage.delete(s.key).catch(() => {})))
}
