import type { MediaAsset } from './catalog'

export type ReviewStatus = 'pending' | 'approved' | 'rejected'

export interface PublicReview {
  id: string
  authorName: string
  rating: number
  text: string
  isVerifiedPurchase: boolean
  createdAt: string
}

export interface RatingSummary {
  average: number
  count: number
  /** Index 0 = 1 star … index 4 = 5 stars. */
  distribution: [number, number, number, number, number]
}

export interface MyReview extends PublicReview {
  status: ReviewStatus
  productId: string
  productName: string
  productSlug: string
}

export interface AdminReview extends MyReview {
  userPhone: string | null
}

export interface BlogCategory {
  id: number
  name: string
  slug: string
  description: string | null
  postCount: number
}

export interface BlogPostCard {
  id: string
  title: string
  slug: string
  excerpt: string | null
  cover: MediaAsset | null
  category: { name: string, slug: string } | null
  publishedAt: string
  readingMinutes: number
}

export interface BlogPostDetail extends BlogPostCard {
  contentHtml: string
  tags: { name: string, slug: string }[]
  authorName: string | null
  seoTitle: string | null
  seoDescription: string | null
  updatedAt: string
}

export interface AdminBlogPostRow {
  id: string
  title: string
  slug: string
  status: 'draft' | 'published'
  categoryName: string | null
  publishedAt: string | null
  updatedAt: string
}

export interface AdminBlogPost {
  id: string
  title: string
  slug: string
  excerpt: string | null
  content: string
  cover: MediaAsset | null
  categoryId: number | null
  tags: string[]
  status: 'draft' | 'published'
  seoTitle: string | null
  seoDescription: string | null
}

export interface PageData {
  id: number
  slug: string
  title: string
  contentHtml: string
  seoTitle: string | null
  seoDescription: string | null
  updatedAt: string
}

export interface AdminPage extends PageData {
  content: string
  isPublished: boolean
}

export interface ContactMessage {
  id: string
  name: string
  phone: string | null
  email: string | null
  subject: string | null
  message: string
  status: 'new' | 'read' | 'archived'
  createdAt: string
}
