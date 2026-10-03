import { and, desc, eq } from 'drizzle-orm'
import { blogCategories, blogPosts, categories, media, pages, productImages, products } from '../db/schema'
import { useAppContext } from '../utils/context'

export interface SitemapEntry {
  path: string
  lastmod?: Date
  images?: { url: string, title?: string | null }[]
}

const STATIC_PATHS = ['/', '/products', '/blog', '/contact']

/** Every public, indexable URL. Hidden categories (and products inside them) are excluded. */
export async function sitemapEntries(): Promise<SitemapEntry[]> {
  const { db, storage } = useAppContext()
  const [cats, productRows, images, posts, blogCats, pageRows] = await Promise.all([
    db.select({ id: categories.id, parentId: categories.parentId, slug: categories.slug, isPublished: categories.isPublished, updatedAt: categories.updatedAt }).from(categories),
    db.select({ id: products.id, slug: products.slug, name: products.name, categoryId: products.categoryId, updatedAt: products.updatedAt })
      .from(products).where(eq(products.status, 'published')).orderBy(desc(products.updatedAt)),
    db.select({ productId: productImages.productId, alt: productImages.alt, sizes: media.sizes })
      .from(productImages).innerJoin(media, eq(productImages.mediaId, media.id)),
    db.select({ slug: blogPosts.slug, updatedAt: blogPosts.updatedAt }).from(blogPosts).where(eq(blogPosts.status, 'published')).orderBy(desc(blogPosts.publishedAt)),
    db.select({ id: blogCategories.id, slug: blogCategories.slug }).from(blogCategories),
    db.select({ slug: pages.slug, updatedAt: pages.updatedAt }).from(pages).where(and(eq(pages.isPublished, true))),
  ])

  // A category is visible only if it and all its ancestors are published.
  const byId = new Map(cats.map(c => [c.id, c]))
  const visible = new Set(cats.filter((c) => {
    for (let cur: typeof c | undefined = c; cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) {
      if (!cur.isPublished) return false
    }
    return true
  }).map(c => c.id))

  const usedBlogCats = new Set(
    (await db.selectDistinct({ id: blogPosts.categoryId }).from(blogPosts).where(eq(blogPosts.status, 'published'))).map(r => r.id),
  )

  const entries: SitemapEntry[] = STATIC_PATHS.map(path => ({ path }))
  for (const c of cats) if (visible.has(c.id)) entries.push({ path: `/products/category/${c.slug}`, lastmod: c.updatedAt })
  for (const p of productRows) {
    if (p.categoryId && !visible.has(p.categoryId)) continue
    entries.push({
      path: `/products/${p.slug}`,
      lastmod: p.updatedAt,
      images: images.filter(i => i.productId === p.id).map(i => ({ url: storage.url(i.sizes.large.key), title: i.alt ?? p.name })),
    })
  }
  for (const c of blogCats) if (usedBlogCats.has(c.id)) entries.push({ path: `/blog/category/${c.slug}` })
  for (const p of posts) entries.push({ path: `/blog/${p.slug}`, lastmod: p.updatedAt })
  for (const p of pageRows) entries.push({ path: p.slug === 'about' ? '/about' : `/pages/${p.slug}`, lastmod: p.updatedAt })
  return entries
}

const escapeXml = (s: string) => s.replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '\'': '&apos;', '"': '&quot;' })[c]!)

/** Absolute URL with non-ASCII (Persian) path segments percent-encoded, as sitemaps require. */
export const absoluteUrl = (appUrl: string, path: string) => new URL(encodeURI(path), appUrl).href

export function renderSitemap(appUrl: string, entries: SitemapEntry[]): string {
  const urls = entries.map((e) => {
    const parts = [`<loc>${escapeXml(absoluteUrl(appUrl, e.path))}</loc>`]
    if (e.lastmod) parts.push(`<lastmod>${e.lastmod.toISOString()}</lastmod>`)
    for (const img of e.images ?? []) {
      parts.push(`<image:image><image:loc>${escapeXml(absoluteUrl(appUrl, img.url))}</image:loc></image:image>`)
    }
    return `<url>${parts.join('')}</url>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>\n`
}

/**
 * robots.txt. Filtered/sorted listing URLs stay crawlable on purpose: they carry
 * noindex + a canonical to the clean listing, which crawlers can only see if allowed in.
 * A site not served over HTTPS (local, staging) asks crawlers to stay out entirely,
 * so test copies never get indexed.
 */
export function renderRobots(appUrl: string): string {
  if (!appUrl.startsWith('https://')) {
    return 'User-agent: *\nDisallow: /\n'
  }
  return [
    'User-agent: *',
    'Disallow: /admin',
    'Disallow: /account',
    'Disallow: /auth',
    'Disallow: /cart',
    'Disallow: /checkout',
    'Disallow: /payment',
    'Disallow: /api/',
    '',
    `Sitemap: ${new URL('/sitemap.xml', appUrl).href}`,
    '',
  ].join('\n')
}
