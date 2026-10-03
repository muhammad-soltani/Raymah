import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { productInputSchema } from '../../shared/schemas/catalog'
import { blogPostInputSchema, contactInputSchema, pageInputSchema } from '../../shared/schemas/content'
import { orders, users } from '../../server/db/schema'
import { getPublishedPost, listPublishedPosts, saveAdminPost, saveBlogCategory } from '../../server/services/blog'
import { getProductDetail } from '../../server/services/catalog'
import { listContactMessages, submitContactMessage } from '../../server/services/contact'
import { readingMinutes, renderMarkdown } from '../../server/services/markdown'
import { deleteAdminPage, getPublishedPage, listAdminPages, saveAdminPage } from '../../server/services/page'
import { saveProduct } from '../../server/services/product'
import { deleteMyReview, listMyReviews, listProductReviews, moderateReview, submitReview } from '../../server/services/review'
import { AppError } from '../../server/utils/api'
import { setupTestDb, TEST_DATABASE_URL } from './setup'

type TestDb = Awaited<ReturnType<typeof setupTestDb>>

async function expectAppError(promise: Promise<unknown>, code: AppError['code']) {
  const error = await promise.then(() => null, (e: unknown) => e)
  expect(error, `expected AppError ${code}`).toBeInstanceOf(AppError)
  expect((error as AppError).code).toBe(code)
}

describe('markdown rendering', () => {
  it('escapes raw HTML and blocks dangerous links', () => {
    const html = renderMarkdown('<script>alert(1)</script>\n\n[x](javascript:alert(1)) <img src=x onerror=alert(1)>')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img src=x')
    expect(html).not.toContain('href="javascript:')
    expect(html).toContain('&lt;script&gt;')
  })

  it('turns # into h2 (the page has the h1) and marks external links', () => {
    const html = renderMarkdown('# عنوان\n\n[سایت](https://example.com) و [داخلی](/products)')
    expect(html).toContain('<h2>عنوان</h2>')
    expect(html).toContain('href="https://example.com" target="_blank" rel="noopener noreferrer"')
    expect(html).toContain('<a href="/products">')
  })

  it('estimates reading time', () => {
    expect(readingMinutes('کلمه '.repeat(900))).toBe(5)
    expect(readingMinutes('')).toBe(1)
  })
})

describe.skipIf(!TEST_DATABASE_URL)('content (integration)', () => {
  let t: TestDb

  beforeAll(async () => {
    t = await setupTestDb()
  })
  beforeEach(() => t.reset())
  afterAll(() => t.close())

  let seq = 0
  async function user(firstName = 'سارا', lastName = 'احمدی') {
    const [u] = await t.db.insert(users).values({ phone: `0913000${String(++seq).padStart(4, '0')}`, firstName, lastName }).returning()
    return u!
  }
  async function product(slug = 'bag') {
    await saveProduct(null, productInputSchema.parse({ name: slug, slug, status: 'published', variants: [{ price: 1_000_000, stock: 5 }] }))
    return slug
  }

  describe('reviews', () => {
    it('hides reviews until approved, then updates the product rating', async () => {
      const slug = await product()
      const [a, b] = [await user(), await user('مریم', 'رضایی')]
      await submitReview(a.id, slug, { rating: 5, text: 'دوخت بسیار تمیز و پارچه عالی.' })
      await submitReview(b.id, slug, { rating: 2, text: 'رنگ با عکس کمی فرق داشت.' })

      expect((await listProductReviews(slug, 1, 10)).total).toBe(0)
      expect((await getProductDetail(slug))!.rating).toEqual({ average: 0, count: 0 })

      const mine = await listMyReviews(a.id)
      await moderateReview(mine[0]!.id, 'approved', a.id)
      const [bReview] = await listMyReviews(b.id)
      await moderateReview(bReview!.id, 'approved', a.id)

      const list = await listProductReviews(slug, 1, 10)
      expect(list.total).toBe(2)
      expect(list.summary.distribution).toEqual([0, 1, 0, 0, 1])
      expect((await getProductDetail(slug))!.rating).toEqual({ average: 3.5, count: 2 })
      expect(list.data.map(r => r.authorName).sort()).toEqual(['سارا ا.', 'مریم ر.'])
    })

    it('editing an approved review sends it back to moderation', async () => {
      const slug = await product()
      const a = await user()
      await submitReview(a.id, slug, { rating: 5, text: 'خیلی خوب بود، ممنون.' })
      await moderateReview((await listMyReviews(a.id))[0]!.id, 'approved', a.id)
      expect((await getProductDetail(slug))!.rating.count).toBe(1)

      await submitReview(a.id, slug, { rating: 1, text: 'متن جدید که هنوز بررسی نشده.' })
      const mine = await listMyReviews(a.id)
      expect(mine).toHaveLength(1) // still one review per user per product
      expect(mine[0]).toMatchObject({ status: 'pending', rating: 1 })
      expect((await getProductDetail(slug))!.rating.count).toBe(0)
      expect((await listProductReviews(slug, 1, 10)).total).toBe(0)
    })

    it('marks verified purchases', async () => {
      const slug = await product()
      const buyer = await user()
      const productRow = await t.db.query.products.findFirst({ where: (p, { eq }) => eq(p.slug, slug) })
      const [order] = await t.db.insert(orders).values({
        userId: buyer.id, status: 'paid', paymentStatus: 'paid', subtotal: 1, shipping: 0, total: 1,
        customerName: 'x', customerPhone: buyer.phone,
        address: { recipientName: 'x', recipientPhone: buyer.phone, province: 'x', city: 'x', postalCode: '1234567890', addressLine: 'x' },
      }).returning()
      const { orderItems } = await import('../../server/db/schema')
      await t.db.insert(orderItems).values({ orderId: order!.id, productId: productRow!.id, productName: 'x', unitPrice: 1, originalUnitPrice: 1, quantity: 1, lineTotal: 1 })

      expect((await submitReview(buyer.id, slug, { rating: 4, text: 'خریدم و راضی هستم.' })).isVerifiedPurchase).toBe(true)
      const other = await user()
      expect((await submitReview(other.id, slug, { rating: 4, text: 'از دوستم شنیدم خوب است.' })).isVerifiedPurchase).toBe(false)
    })

    it('rejected reviews stay hidden; users can delete only their own', async () => {
      const slug = await product()
      const [a, b] = [await user(), await user()]
      await submitReview(a.id, slug, { rating: 1, text: 'متن نامناسب برای نمایش عمومی.' })
      const id = (await listMyReviews(a.id))[0]!.id
      await moderateReview(id, 'rejected', a.id)
      expect((await listProductReviews(slug, 1, 10)).total).toBe(0)
      await expectAppError(deleteMyReview(b.id, id), 'NOT_FOUND')
      await deleteMyReview(a.id, id)
      expect(await listMyReviews(a.id)).toEqual([])
    })

    it('cannot review unpublished products', async () => {
      const a = await user()
      await saveProduct(null, productInputSchema.parse({ name: 'draft', slug: 'draft', status: 'draft', variants: [{ price: 1_000_000, stock: 1 }] }))
      await expectAppError(submitReview(a.id, 'draft', { rating: 5, text: 'این محصول هنوز منتشر نشده.' }), 'NOT_FOUND')
    })
  })

  describe('blog', () => {
    const post = (o: Record<string, unknown>) => blogPostInputSchema.parse({ content: '## بخش اول\n\nمتن مقاله', ...o })

    it('publishes posts with rendered HTML, categories, tags and unique slugs', async () => {
      const author = await user()
      const cat = await saveBlogCategory(null, { name: 'آموزش دوخت', slug: '', description: null })
      expect(cat.slug).toBe('آموزش-دوخت')

      await saveAdminPost(null, post({ title: 'پیش‌نویس', status: 'draft' }), author.id)
      const id = await saveAdminPost(null, post({ title: 'نگهداری از کیف پارچه‌ای', status: 'published', categoryId: cat.id, tags: ['نگهداری', 'پارچه'] }), author.id)
      await saveAdminPost(null, post({ title: 'نگهداری از کیف پارچه‌ای', status: 'published' }), author.id)

      const all = await listPublishedPosts({ page: 1, perPage: 10 })
      expect(all.total).toBe(2)
      expect(all.data.map(p => p.slug).sort()).toEqual(['نگهداری-از-کیف-پارچه-ای', 'نگهداری-از-کیف-پارچه-ای-2'])
      expect((await listPublishedPosts({ category: cat.slug, page: 1, perPage: 10 })).total).toBe(1)
      expect((await listPublishedPosts({ tag: 'پارچه', page: 1, perPage: 10 })).total).toBe(1)
      expect((await listPublishedPosts({ category: 'missing', page: 1, perPage: 10 })).notFound).toBe(true)

      const detail = (await getPublishedPost('نگهداری-از-کیف-پارچه-ای'))!
      expect(detail.contentHtml).toContain('<h2>بخش اول</h2>')
      expect(detail.excerpt).toBe('بخش اول متن مقاله')
      expect(detail.authorName).toBe('سارا احمدی')
      expect(detail.tags.map(x => x.name).sort()).toEqual(['پارچه', 'نگهداری'].sort())
      expect(await getPublishedPost('پیش‌نویس')).toBeNull()

      // Unpublishing hides it but keeps the original publish date.
      await saveAdminPost(id, post({ title: 'نگهداری از کیف پارچه‌ای', slug: 'نگهداری-از-کیف-پارچه-ای', status: 'draft' }), author.id)
      expect(await getPublishedPost('نگهداری-از-کیف-پارچه-ای')).toBeNull()
    })
  })

  describe('pages', () => {
    it('keeps the About page undeletable and its slug fixed', async () => {
      const about = (await listAdminPages()).find(p => p.slug === 'about')!
      await saveAdminPage(about.id, pageInputSchema.parse({ title: 'درباره رایماه', slug: 'something-else', content: 'ما **دست‌دوز** می‌سازیم.', isPublished: false }))
      const page = (await getPublishedPage('about'))!
      expect(page.title).toBe('درباره رایماه')
      expect(page.contentHtml).toContain('<strong>دست‌دوز</strong>')
      await expectAppError(deleteAdminPage(about.id), 'CONFLICT')
    })

    it('hides unpublished pages and allows deleting custom pages', async () => {
      const terms = await saveAdminPage(null, pageInputSchema.parse({ title: 'قوانین', slug: 'terms', content: 'متن', isPublished: false }))
      expect(await getPublishedPage('terms')).toBeNull()
      await saveAdminPage(terms.id, pageInputSchema.parse({ title: 'قوانین', slug: 'terms', content: 'متن', isPublished: true }))
      expect(await getPublishedPage('terms')).not.toBeNull()
      await expectAppError(saveAdminPage(null, pageInputSchema.parse({ title: 'دوباره', slug: 'terms' })), 'CONFLICT')
      await deleteAdminPage(terms.id)
    })
  })

  describe('contact form', () => {
    const msg = (o: Record<string, unknown> = {}) => contactInputSchema.parse({ name: 'علی', phone: '09121234567', message: 'سلام، برای سفارش اختصاصی سؤال دارم.', ...o })

    it('requires a way to reply', () => {
      expect(contactInputSchema.safeParse({ name: 'علی', message: 'سلام، سؤالی داشتم درباره سفارش.' }).success).toBe(false)
      expect(contactInputSchema.safeParse({ name: 'علی', email: 'ali@example.com', message: 'سلام، سؤالی داشتم درباره سفارش.' }).success).toBe(true)
    })

    it('silently drops honeypot submissions and rate-limits per IP', async () => {
      await submitContactMessage(msg({ website: 'http://spam.example' }), { ip: '1.2.3.4', userId: null })
      expect((await listContactMessages({ page: 1, perPage: 10 })).total).toBe(0)

      for (let i = 0; i < 5; i++) await submitContactMessage(msg(), { ip: '1.2.3.4', userId: null })
      await expectAppError(submitContactMessage(msg(), { ip: '1.2.3.4', userId: null }), 'RATE_LIMITED')
      await submitContactMessage(msg(), { ip: '5.6.7.8', userId: null })
      const inbox = await listContactMessages({ status: 'new', page: 1, perPage: 10 })
      expect(inbox.total).toBe(6)
    })
  })

  it('reviews of a deleted user keep their text', async () => {
    const slug = await product()
    const a = await user()
    await submitReview(a.id, slug, { rating: 5, text: 'بسیار عالی و خوش‌دوخت.' })
    await moderateReview((await listMyReviews(a.id))[0]!.id, 'approved', a.id)
    await t.db.delete(users).where(eq(users.id, a.id))
    expect((await listProductReviews(slug, 1, 10)).data[0]!.authorName).toBe('سارا ا.')
  })
})
