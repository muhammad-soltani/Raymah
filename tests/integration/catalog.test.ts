import { existsSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { productInputSchema, productListQuerySchema, type ProductInput } from '../../shared/schemas/catalog'
import { createAttribute, deleteAttribute, updateAttribute } from '../../server/services/attribute'
import { getFilterFacets, getProductDetail, listProducts } from '../../server/services/catalog'
import { createCategory, deleteCategory, getCategoryPage, getCategoryTree, updateCategory } from '../../server/services/category'
import { deleteMedia, uploadImage } from '../../server/services/media'
import { deleteProduct, getAdminProduct, saveProduct, setProductStatus } from '../../server/services/product'
import { AppError } from '../../server/utils/api'
import { setupTestDb, TEST_DATABASE_URL } from './setup'

type TestDb = Awaited<ReturnType<typeof setupTestDb>>

async function expectAppError(promise: Promise<unknown>, code: AppError['code']) {
  const error = await promise.then(() => null, (e: unknown) => e)
  expect(error, `expected AppError ${code}`).toBeInstanceOf(AppError)
  expect((error as AppError).code).toBe(code)
  return error as AppError
}

const list = (q: Record<string, unknown> = {}) => listProducts(productListQuerySchema.parse(q))

function product(overrides: Partial<ProductInput> & { name: string }): ProductInput {
  return productInputSchema.parse({
    status: 'published',
    variants: [{ price: 1_000_000, stock: 5 }],
    ...overrides,
  })
}

async function pngBuffer(width = 1200, height = 900) {
  return sharp({ create: { width, height, channels: 3, background: '#d9a0a8' } }).png().toBuffer()
}

describe.skipIf(!TEST_DATABASE_URL)('catalog (integration)', () => {
  let t: TestDb

  beforeAll(async () => {
    t = await setupTestDb()
  })
  beforeEach(() => t.reset())
  afterAll(() => t.close())

  describe('media upload', () => {
    it('stores three WebP sizes and never enlarges', async () => {
      const asset = await uploadImage({ data: await pngBuffer(), filename: 'bag.png', contentType: 'image/png' }, null)
      expect(asset.sizes.thumb.width).toBe(320)
      expect(asset.sizes.card.width).toBe(720)
      expect(asset.sizes.large.width).toBe(1200) // original is smaller than 1600
      for (const size of Object.values(asset.sizes)) {
        expect(size.url).toMatch(/^\/media\/[0-9a-f]{2}\/[0-9a-f-]{36}-(thumb|card|large)\.webp$/)
        expect(existsSync(join(t.uploadDir, size.url.replace('/media/', '')))).toBe(true)
      }
    })

    it('rejects files whose content does not match the extension', async () => {
      const fake = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
      await expectAppError(uploadImage({ data: fake, filename: 'evil.png' }, null), 'UPLOAD_FAILED')
      await expectAppError(uploadImage({ data: await pngBuffer(), filename: 'image.jpg' }, null), 'UPLOAD_FAILED')
      await expectAppError(uploadImage({ data: await pngBuffer(), filename: 'image.svg' }, null), 'UPLOAD_FAILED')
      await expectAppError(uploadImage({ data: await pngBuffer(), filename: 'x.png', contentType: 'text/html' }, null), 'UPLOAD_FAILED')
    })

    it('rejects corrupt images with a valid header', async () => {
      const header = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4])
      await expectAppError(uploadImage({ data: header, filename: 'broken.png' }, null), 'UPLOAD_FAILED')
    })

    it('refuses to delete an image used by a product, and removes files otherwise', async () => {
      const used = await uploadImage({ data: await pngBuffer(), filename: 'a.png' }, null)
      await saveProduct(null, product({ name: 'کیف', images: [{ mediaId: used.id, alt: null }] }))
      await expectAppError(deleteMedia(used.id), 'CONFLICT')

      const free = await uploadImage({ data: await pngBuffer(), filename: 'b.png' }, null)
      await deleteMedia(free.id)
      expect(existsSync(join(t.uploadDir, free.sizes.large.url.replace('/media/', '')))).toBe(false)
    })
  })

  describe('categories', () => {
    it('builds a tree, generates Persian slugs, and hides unpublished branches', async () => {
      const bags = await createCategory({ name: 'کیف‌ها', slug: '', parentId: null, description: null, imageId: null, isPublished: true, seoTitle: null, seoDescription: null })
      expect(bags.slug).toBe('کیف-ها')
      const backpacks = await createCategory({ name: 'کوله پشتی', slug: 'backpacks', parentId: bags.id, description: null, imageId: null, isPublished: true, seoTitle: null, seoDescription: null })

      const tree = await getCategoryTree()
      expect(tree).toHaveLength(1)
      expect(tree[0]!.children.map(c => c.slug)).toEqual(['backpacks'])
      expect((await getCategoryPage('backpacks'))!.breadcrumbs.map(b => b.slug)).toEqual(['کیف-ها', 'backpacks'])

      await updateCategory(bags.id, { name: 'کیف‌ها', slug: 'کیف-ها', parentId: null, description: null, imageId: null, isPublished: false, seoTitle: null, seoDescription: null })
      expect(await getCategoryTree()).toEqual([])
      expect(await getCategoryPage('backpacks')).toBeNull()
    })

    it('prevents cycles, duplicate slugs and deleting a parent', async () => {
      const base = { description: null, imageId: null, isPublished: true, seoTitle: null, seoDescription: null }
      const a = await createCategory({ ...base, name: 'A', slug: 'a', parentId: null })
      const b = await createCategory({ ...base, name: 'B', slug: 'b', parentId: a.id })
      await expectAppError(updateCategory(a.id, { ...base, name: 'A', slug: 'a', parentId: b.id }), 'VALIDATION_ERROR')
      await expectAppError(createCategory({ ...base, name: 'A2', slug: 'a', parentId: null }), 'CONFLICT')
      await expectAppError(deleteCategory(a.id), 'CONFLICT')
      await deleteCategory(b.id)
      await deleteCategory(a.id)
    })
  })

  describe('products and variants', () => {
    async function colorAttr() {
      const attr = await createAttribute({ name: 'رنگ', slug: 'color', isFilterable: true, values: [
        { value: 'قرمز', colorHex: '#cc3344' },
        { value: 'آبی', colorHex: '#3355cc' },
      ] })
      const values = (await import('../../server/services/attribute')).listAttributes()
      const found = (await values).find(a => a.id === attr!.id)!
      return { attr: attr!, red: found.values[0]!.id, blue: found.values[1]!.id }
    }

    it('saves variants and computes price range, stock and availability', async () => {
      const { red, blue } = await colorAttr()
      const id = await saveProduct(null, product({
        name: 'کوله کتان',
        variants: [
          { price: 2_000_000, discountPrice: 1_500_000, stock: 0, attributeValueIds: [red] },
          { price: 1_800_000, stock: 3, attributeValueIds: [blue] },
        ],
      }))
      const detail = (await getProductDetail('کوله-کتان'))!
      expect(detail.price).toBe(1_500_000)
      expect(detail.compareAtPrice).toBe(2_000_000)
      expect(detail.inStock).toBe(true)
      expect(detail.options[0]!.values.map(v => v.value)).toEqual(['قرمز', 'آبی'])

      // Editing keeps variant ids and removes omitted variants.
      const admin = await getAdminProduct(id)
      const [first] = admin.variants
      await saveProduct(id, product({ name: 'کوله کتان', slug: admin.slug, variants: [{ ...first!, stock: 0, attributeValueIds: [red] }] }))
      const after = await getAdminProduct(id)
      expect(after.variants.map(v => v.id)).toEqual([first!.id])
      expect((await getProductDetail('کوله-کتان'))!.inStock).toBe(false)
    })

    it('rejects inconsistent or duplicate variant options', async () => {
      const { red, blue } = await colorAttr()
      await expectAppError(saveProduct(null, product({ name: 'XX', variants: [
        { price: 1_000_000, stock: 1, attributeValueIds: [red] },
        { price: 1_000_000, stock: 1, attributeValueIds: [red] },
      ] })), 'VALIDATION_ERROR')
      await expectAppError(saveProduct(null, product({ name: 'YY', variants: [
        { price: 1_000_000, stock: 1, attributeValueIds: [red] },
        { price: 1_000_000, stock: 1, attributeValueIds: [] },
      ] })), 'VALIDATION_ERROR')
      await expectAppError(saveProduct(null, product({ name: 'ZZ', variants: [
        { price: 1_000_000, stock: 1, attributeValueIds: [red, blue] },
      ] })), 'VALIDATION_ERROR')
    })

    it('rejects a discount that is not below the price', () => {
      expect(() => product({ name: 'XX', variants: [{ price: 1_000_000, discountPrice: 1_000_000, stock: 1 }] })).toThrow()
    })

    it('makes slugs unique automatically', async () => {
      await saveProduct(null, product({ name: 'جعبه پارچه‌ای' }))
      const second = await saveProduct(null, product({ name: 'جعبه پارچه‌ای' }))
      expect((await getAdminProduct(second)).slug).toBe('جعبه-پارچه-ای-2')
    })

    it('does not allow deleting an attribute value that products use', async () => {
      const { attr, red } = await colorAttr()
      await saveProduct(null, product({ name: 'کیف', variants: [{ price: 1_000_000, stock: 1, attributeValueIds: [red] }] }))
      await expectAppError(updateAttribute(attr.id, { name: 'رنگ', slug: 'color', isFilterable: true, values: [] }), 'CONFLICT')
      await expectAppError(deleteAttribute(attr.id), 'CONFLICT')
    })
  })

  describe('storefront listing', () => {
    it('shows only published products in visible categories', async () => {
      const base = { description: null, imageId: null, seoTitle: null, seoDescription: null, parentId: null }
      const hidden = await createCategory({ ...base, name: 'Hidden', slug: 'hidden', isPublished: false })
      await saveProduct(null, product({ name: 'Visible' }))
      await saveProduct(null, product({ name: 'Draft', status: 'draft' }))
      await saveProduct(null, product({ name: 'In hidden category', categoryId: hidden.id }))

      const { data } = await list()
      expect(data.map(p => p.name)).toEqual(['Visible'])
      expect(await getProductDetail('draft')).toBeNull()
      expect(await getProductDetail('in-hidden-category')).toBeNull()
    })

    it('searches Persian text regardless of Arabic/Persian letters and tags', async () => {
      await saveProduct(null, product({ name: 'کیف دستی کتان', tags: ['هدیه'] }))
      await saveProduct(null, product({ name: 'جعبه زیپ‌دار' }))
      expect((await list({ q: 'كيف' })).data.map(p => p.name)).toEqual(['کیف دستی کتان']) // Arabic ك/ي
      expect((await list({ q: 'هدیه' })).total).toBe(1)
      expect((await list({ q: 'کیف جعبه' })).total).toBe(0) // all words must match
      expect((await list({ q: '100%_' })).total).toBe(0) // wildcards are escaped
    })

    it('filters by category (incl. children), price, stock and attributes; sorts by price', async () => {
      const base = { description: null, imageId: null, isPublished: true, seoTitle: null, seoDescription: null }
      const bags = await createCategory({ ...base, name: 'Bags', slug: 'bags', parentId: null })
      const mini = await createCategory({ ...base, name: 'Mini', slug: 'mini', parentId: bags.id })
      const attr = await createAttribute({ name: 'رنگ', slug: 'color', isFilterable: true, values: [{ value: 'قرمز', colorHex: null }, { value: 'آبی', colorHex: null }] })
      const values = (await (await import('../../server/services/attribute')).listAttributes()).find(a => a.id === attr!.id)!.values
      const [red, blue] = [values[0]!.id, values[1]!.id]

      await saveProduct(null, product({ name: 'Cheap red', categoryId: mini.id, variants: [{ price: 500_000, stock: 1, attributeValueIds: [red] }] }))
      await saveProduct(null, product({ name: 'Pricey blue', categoryId: bags.id, variants: [{ price: 3_000_000, stock: 0, attributeValueIds: [blue] }] }))
      await saveProduct(null, product({ name: 'Elsewhere' }))

      expect((await list({ category: 'bags', sort: 'price_asc' })).data.map(p => p.name)).toEqual(['Cheap red', 'Pricey blue'])
      expect((await list({ category: 'bags', sort: 'price_desc' })).data.map(p => p.name)).toEqual(['Pricey blue', 'Cheap red'])
      expect((await list({ category: 'mini' })).total).toBe(1)
      expect((await list({ maxPrice: '1000000' })).data.map(p => p.name).sort()).toEqual(['Cheap red', 'Elsewhere'])
      expect((await list({ inStock: '1', category: 'bags' })).data.map(p => p.name)).toEqual(['Cheap red'])
      expect((await list({ v: `${blue}` })).data.map(p => p.name)).toEqual(['Pricey blue'])
      expect((await list({ v: `${red},${blue}` })).total).toBe(2) // OR within one attribute
      expect((await list({ category: 'missing' })).notFound).toBe(true)

      const facets = await getFilterFacets('bags')
      expect(facets.price).toEqual({ min: 500_000, max: 3_000_000 })
      expect(facets.attributes[0]!.values.map(v => [v.value, v.count])).toEqual([['قرمز', 1], ['آبی', 1]])
    })

    it('unpublishing and deleting remove a product from the store', async () => {
      const id = await saveProduct(null, product({ name: 'Temp' }))
      await setProductStatus(id, 'draft')
      expect((await list()).total).toBe(0)
      await setProductStatus(id, 'published')
      expect((await list()).total).toBe(1)
      await deleteProduct(id)
      expect((await list()).total).toBe(0)
    })
  })
})
