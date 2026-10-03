import { z } from 'zod'
import { SLUG_PATTERN, slugify } from '../utils/text'

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform(v => v || null)

/** Empty → derived later from the name; otherwise normalized and validated. */
export const slugSchema = z.string().trim().max(80).optional().transform(v => (v ? slugify(v) : ''))
  .refine(v => v === '' || SLUG_PATTERN.test(v), 'نامک فقط می‌تواند شامل حروف، اعداد و خط تیره باشد.')

const seoFields = {
  seoTitle: optionalText(70),
  seoDescription: optionalText(170),
}

/** Amounts are integer Rial. */
const rialSchema = z.number().int('مبلغ باید عدد صحیح باشد.').min(0, 'مبلغ نمی‌تواند منفی باشد.').max(100_000_000_000)

export const categoryInputSchema = z.object({
  name: z.string().trim().min(2, 'نام دسته را وارد کنید.').max(80),
  slug: slugSchema,
  parentId: z.number().int().positive().nullish().transform(v => v ?? null),
  description: optionalText(2000),
  imageId: z.uuid().nullish().transform(v => v ?? null),
  isPublished: z.boolean().default(true),
  ...seoFields,
})

export const categoryReorderSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(500),
})

export const attributeInputSchema = z.object({
  name: z.string().trim().min(1, 'نام ویژگی را وارد کنید.').max(50),
  slug: slugSchema,
  isFilterable: z.boolean().default(true),
  values: z.array(z.object({
    id: z.number().int().positive().optional(),
    value: z.string().trim().min(1, 'مقدار را وارد کنید.').max(50),
    colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'کد رنگ نامعتبر است.').nullish().transform(v => v ?? null),
  })).max(100),
})

export const variantInputSchema = z.object({
  id: z.uuid().optional(),
  sku: optionalText(64),
  price: rialSchema.min(1000, 'قیمت را وارد کنید.'),
  discountPrice: rialSchema.nullish().transform(v => v ?? null),
  stock: z.number().int().min(0, 'موجودی نمی‌تواند منفی باشد.').max(1_000_000),
  isActive: z.boolean().default(true),
  attributeValueIds: z.array(z.number().int().positive()).max(10).default([]),
}).refine(v => v.discountPrice === null || v.discountPrice < v.price, {
  message: 'قیمت با تخفیف باید کمتر از قیمت اصلی باشد.',
  path: ['discountPrice'],
})

export const productInputSchema = z.object({
  name: z.string().trim().min(2, 'نام محصول را وارد کنید.').max(150),
  slug: slugSchema,
  shortDescription: optionalText(300),
  description: optionalText(20_000),
  status: z.enum(['draft', 'published', 'archived']).default('draft'),
  categoryId: z.number().int().positive().nullish().transform(v => v ?? null),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  /** Descriptive attributes (e.g. material) shown on the product page and usable as filters. */
  attributeValueIds: z.array(z.number().int().positive()).max(50).default([]),
  images: z.array(z.object({
    mediaId: z.uuid(),
    alt: optionalText(200),
  })).max(20).default([]),
  variants: z.array(variantInputSchema).min(1, 'حداقل یک تنوع (قیمت و موجودی) لازم است.').max(100),
  ...seoFields,
})

export const productStatusSchema = z.object({
  status: z.enum(['draft', 'published', 'archived']),
})

export const PRODUCT_SORTS = ['newest', 'price_asc', 'price_desc', 'in_stock'] as const

const idList = z.string().optional().transform(v =>
  (v ?? '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 30))

const optionalNonNegInt = z.coerce.number().int().min(0).optional().catch(undefined)

export const productListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(),
  tag: z.string().trim().max(80).optional(),
  /** Comma-separated attribute value ids; OR within an attribute, AND across attributes. */
  v: idList,
  minPrice: optionalNonNegInt,
  maxPrice: optionalNonNegInt,
  inStock: z.enum(['1', 'true']).optional().transform(Boolean),
  sort: z.enum(PRODUCT_SORTS).default('newest').catch('newest'),
  page: z.coerce.number().int().min(1).max(1000).default(1).catch(1),
  perPage: z.coerce.number().int().min(1).max(48).default(24).catch(24),
})

export const adminProductListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['draft', 'published', 'archived']).optional().catch(undefined),
  categoryId: z.coerce.number().int().positive().optional().catch(undefined),
  page: z.coerce.number().int().min(1).default(1).catch(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20).catch(20),
})

export const mediaListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1).catch(1),
  perPage: z.coerce.number().int().min(1).max(100).default(40).catch(40),
})

export const mediaUpdateSchema = z.object({
  alt: optionalText(200),
})

export type CategoryInput = z.output<typeof categoryInputSchema>
export type AttributeInput = z.output<typeof attributeInputSchema>
export type ProductInput = z.output<typeof productInputSchema>
export type VariantInput = z.output<typeof variantInputSchema>
export type ProductListQuery = z.output<typeof productListQuerySchema>
export type AdminProductListQuery = z.output<typeof adminProductListQuerySchema>
export type ProductSort = typeof PRODUCT_SORTS[number]
