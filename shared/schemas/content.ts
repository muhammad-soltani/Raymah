import { z } from 'zod'
import { phoneSchema } from './auth'
import { slugSchema } from './catalog'

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform(v => v || null)

// ---------- reviews ----------
export const reviewInputSchema = z.object({
  rating: z.number().int().min(1, 'امتیاز را انتخاب کنید.').max(5),
  text: z.string().trim().min(10, 'نظر شما باید حداقل ۱۰ حرف باشد.').max(2000, 'حداکثر ۲۰۰۰ حرف.'),
})

export const reviewListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1).catch(1),
  perPage: z.coerce.number().int().min(1).max(50).default(10).catch(10),
})

export const adminReviewListQuerySchema = reviewListQuerySchema.extend({
  status: z.enum(['pending', 'approved', 'rejected']).optional().catch(undefined),
  perPage: z.coerce.number().int().min(1).max(100).default(20).catch(20),
})

export const reviewModerationSchema = z.object({
  status: z.enum(['approved', 'rejected']),
})

// ---------- blog ----------
export const blogCategoryInputSchema = z.object({
  name: z.string().trim().min(2, 'نام دسته را وارد کنید.').max(60),
  slug: slugSchema,
  description: optionalText(500),
})

export const blogPostInputSchema = z.object({
  title: z.string().trim().min(3, 'عنوان را وارد کنید.').max(150),
  slug: slugSchema,
  excerpt: optionalText(400),
  content: z.string().max(100_000, 'متن بیش از حد طولانی است.').default(''),
  coverImageId: z.uuid().nullish().transform(v => v ?? null),
  categoryId: z.number().int().positive().nullish().transform(v => v ?? null),
  tags: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
  status: z.enum(['draft', 'published']).default('draft'),
  seoTitle: optionalText(70),
  seoDescription: optionalText(170),
})

export const blogListQuerySchema = z.object({
  category: z.string().trim().max(80).optional(),
  tag: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1).catch(1),
  perPage: z.coerce.number().int().min(1).max(30).default(9).catch(9),
})

export const adminBlogListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['draft', 'published']).optional().catch(undefined),
  page: z.coerce.number().int().min(1).default(1).catch(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20).catch(20),
})

// ---------- pages ----------
export const pageInputSchema = z.object({
  title: z.string().trim().min(2, 'عنوان را وارد کنید.').max(100),
  slug: slugSchema,
  content: z.string().max(100_000).default(''),
  isPublished: z.boolean().default(true),
  seoTitle: optionalText(70),
  seoDescription: optionalText(170),
})

export const markdownPreviewSchema = z.object({ content: z.string().max(100_000) })

// ---------- contact ----------
export const contactInputSchema = z.object({
  name: z.string().trim().min(2, 'نام خود را وارد کنید.').max(80),
  phone: z.union([z.literal(''), phoneSchema]).optional().transform(v => v || null),
  email: z.union([z.literal(''), z.email('ایمیل معتبر نیست.')]).optional().transform(v => v || null),
  subject: optionalText(120),
  message: z.string().trim().min(10, 'پیام شما باید حداقل ۱۰ حرف باشد.').max(3000, 'حداکثر ۳۰۰۰ حرف.'),
  /** Honeypot: humans never fill this hidden field. */
  website: z.string().max(200).optional(),
}).refine(v => v.phone || v.email, { message: 'شماره موبایل یا ایمیل را برای پاسخ وارد کنید.', path: ['phone'] })

export const adminContactListQuerySchema = z.object({
  status: z.enum(['new', 'read', 'archived']).optional().catch(undefined),
  page: z.coerce.number().int().min(1).default(1).catch(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20).catch(20),
})

export const contactStatusSchema = z.object({ status: z.enum(['new', 'read', 'archived']) })

export type ReviewInput = z.output<typeof reviewInputSchema>
export type BlogPostInput = z.output<typeof blogPostInputSchema>
export type BlogCategoryInput = z.output<typeof blogCategoryInputSchema>
export type PageInput = z.output<typeof pageInputSchema>
export type ContactInput = z.output<typeof contactInputSchema>
