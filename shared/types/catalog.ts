export type MediaSizeName = 'thumb' | 'card' | 'large'

export interface MediaSize {
  url: string
  width: number
  height: number
}

export interface MediaAsset {
  id: string
  alt: string | null
  width: number
  height: number
  sizes: Record<MediaSizeName, MediaSize>
}

export interface AdminMedia extends MediaAsset {
  originalName: string
  bytes: number
  createdAt: string
  usageCount: number
}

export interface CategorySummary {
  id: number
  name: string
  slug: string
  parentId: number | null
  image: MediaAsset | null
}

export interface CategoryNode extends CategorySummary {
  children: CategoryNode[]
}

export interface CategoryPage extends CategorySummary {
  description: string | null
  seoTitle: string | null
  seoDescription: string | null
  /** Root → this category. */
  breadcrumbs: { name: string, slug: string }[]
  children: CategorySummary[]
}

export interface ProductCardData {
  id: string
  name: string
  slug: string
  shortDescription: string | null
  /** Lowest current price across active variants (Rial). */
  price: number
  /** Original price when that variant is discounted. */
  compareAtPrice: number | null
  inStock: boolean
  hasVariants: boolean
  image: MediaAsset | null
}

export interface AttributeValueOption {
  id: number
  value: string
  slug: string
  colorHex: string | null
}

export interface ProductOption {
  attributeId: number
  name: string
  slug: string
  values: AttributeValueOption[]
}

export interface ProductVariantData {
  id: string
  sku: string | null
  price: number
  discountPrice: number | null
  stock: number
  attributeValueIds: number[]
}

export interface ProductDetail {
  id: string
  name: string
  slug: string
  shortDescription: string | null
  description: string | null
  seoTitle: string | null
  seoDescription: string | null
  category: { name: string, slug: string } | null
  breadcrumbs: { name: string, slug: string }[]
  images: MediaAsset[]
  variants: ProductVariantData[]
  /** Attributes that distinguish variants (rendered as pickers). */
  options: ProductOption[]
  /** Descriptive attributes (rendered as a spec list). */
  specs: { name: string, values: string[] }[]
  tags: { name: string, slug: string }[]
  price: number
  compareAtPrice: number | null
  inStock: boolean
  /** From approved reviews. */
  rating: { average: number, count: number }
  updatedAt: string
}

export interface FilterFacets {
  attributes: (ProductOption & { values: (AttributeValueOption & { count: number })[] })[]
  price: { min: number, max: number } | null
}

export interface AdminAttribute {
  id: number
  name: string
  slug: string
  isFilterable: boolean
  values: AttributeValueOption[]
}

export interface AdminCategory extends CategorySummary {
  description: string | null
  isPublished: boolean
  sortOrder: number
  seoTitle: string | null
  seoDescription: string | null
  productCount: number
}

export interface AdminProductRow {
  id: string
  name: string
  slug: string
  status: 'draft' | 'published' | 'archived'
  categoryName: string | null
  price: number
  totalStock: number
  variantCount: number
  image: MediaAsset | null
  updatedAt: string
}

export interface AdminProduct {
  id: string
  name: string
  slug: string
  shortDescription: string | null
  description: string | null
  status: 'draft' | 'published' | 'archived'
  categoryId: number | null
  tags: string[]
  attributeValueIds: number[]
  images: { media: MediaAsset, alt: string | null }[]
  variants: (ProductVariantData & { isActive: boolean })[]
  seoTitle: string | null
  seoDescription: string | null
  createdAt: string
  updatedAt: string
}
