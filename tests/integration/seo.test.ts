import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { productInputSchema } from '../../shared/schemas/catalog'
import { blogPostInputSchema } from '../../shared/schemas/content'
import { users } from '../../server/db/schema'
import { saveAdminPost } from '../../server/services/blog'
import { createCategory } from '../../server/services/category'
import { saveProduct } from '../../server/services/product'
import { renderRobots, renderSitemap, sitemapEntries } from '../../server/services/seo'
import { setupTestDb, TEST_DATABASE_URL } from './setup'

describe('robots.txt', () => {
  it('blocks everything on non-HTTPS (local/staging) sites', () => {
    expect(renderRobots('http://localhost:8200')).toBe('User-agent: *\nDisallow: /\n')
  })
  it('allows the store but not private areas in production', () => {
    const robots = renderRobots('https://raymah.ir')
    expect(robots).toContain('Disallow: /admin')
    expect(robots).toContain('Disallow: /checkout')
    expect(robots).not.toMatch(/^Disallow: \/$/m)
    expect(robots).toContain('Sitemap: https://raymah.ir/sitemap.xml')
  })
})

describe.skipIf(!TEST_DATABASE_URL)('sitemap (integration)', () => {
  let t: Awaited<ReturnType<typeof setupTestDb>>
  beforeAll(async () => {
    t = await setupTestDb()
  })
  beforeEach(() => t.reset())
  afterAll(() => t.close())

  it('lists only public pages, with encoded Persian URLs', async () => {
    const base = { description: null, imageId: null, seoTitle: null, seoDescription: null, parentId: null }
    const shown = await createCategory({ ...base, name: 'کیف‌ها', slug: '', isPublished: true })
    const hidden = await createCategory({ ...base, name: 'Hidden', slug: 'hidden', isPublished: false })
    const product = (o: Record<string, unknown>) => productInputSchema.parse({ variants: [{ price: 1_000_000, stock: 1 }], ...o })
    await saveProduct(null, product({ name: 'کیف کتان', status: 'published', categoryId: shown.id }))
    await saveProduct(null, product({ name: 'Draft', status: 'draft' }))
    await saveProduct(null, product({ name: 'In hidden', status: 'published', categoryId: hidden.id }))
    const [author] = await t.db.insert(users).values({ phone: '09150000001' }).returning()
    await saveAdminPost(null, blogPostInputSchema.parse({ title: 'راهنمای شست‌وشو', status: 'published' }), author!.id)
    await saveAdminPost(null, blogPostInputSchema.parse({ title: 'Unpublished', status: 'draft' }), author!.id)

    const paths = (await sitemapEntries()).map(e => e.path)
    expect(paths).toEqual(expect.arrayContaining(['/', '/products', '/blog', '/contact', '/about', '/products/category/کیف-ها', '/products/کیف-کتان', '/blog/راهنمای-شست-وشو']))
    expect(paths.some(p => /draft|hidden|unpublished/i.test(p))).toBe(false)

    const xml = renderSitemap('https://raymah.ir', await sitemapEntries())
    expect(xml).toContain('<loc>https://raymah.ir/products/%DA%A9%DB%8C%D9%81-%DA%A9%D8%AA%D8%A7%D9%86</loc>')
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
  })
})
