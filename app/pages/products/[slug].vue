<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { ProductCardData, ProductDetail } from '#shared/types/catalog'

const route = useRoute()
const slug = computed(() => String(route.params.slug))
const store = useStoreConfig()
const appUrl = useRuntimeConfig().public.appUrl
const toast = useToast()

const { data, error } = await useFetch<ApiSuccess<ProductDetail>>(() => `/api/v1/products/${encodeURIComponent(slug.value)}`, {
  key: computed(() => `product:${slug.value}`),
})
if (error.value || !data.value) {
  throw createError({ statusCode: 404, statusMessage: 'Product not found', fatal: true })
}
const product = computed(() => data.value!.data)

// --- variant selection: the one in ?variant= (links from Torob etc.), else the first in-stock one ---
function initialSelection(p: ProductDetail) {
  const requested = typeof route.query.variant === 'string' ? p.variants.find(v => v.id === route.query.variant) : undefined
  const start = requested ?? p.variants.find(v => v.stock > 0) ?? p.variants[0]
  const selection: Record<number, number> = {}
  for (const opt of p.options) {
    const valueId = opt.values.find(v => start?.attributeValueIds.includes(v.id))?.id
    if (valueId) selection[opt.attributeId] = valueId
  }
  return selection
}
const selection = ref(initialSelection(product.value))
watch(product, p => (selection.value = initialSelection(p)))

const variant = computed(() => {
  const ids = Object.values(selection.value)
  return product.value.variants.find(v => ids.every(id => v.attributeValueIds.includes(id))
    && v.attributeValueIds.length === product.value.options.length) ?? null
})
const price = computed(() => variant.value ? (variant.value.discountPrice ?? variant.value.price) : product.value.price)
const compareAt = computed(() => variant.value ? (variant.value.discountPrice !== null ? variant.value.price : null) : product.value.compareAtPrice)
const stock = computed(() => variant.value?.stock ?? 0)

const quantity = ref(1)
watch(variant, () => (quantity.value = 1))

const { add, count: cartCount } = useCart()
const adding = ref(false)
async function addToCart() {
  if (!variant.value) return
  adding.value = true
  try {
    const added = await add(variant.value.id, quantity.value)
    if (added) toast.success('به سبد خرید اضافه شد.')
    else toast.info('حداکثر تعداد موجود از این کالا در سبد شماست.')
  } catch (error) {
    toast.error(parseApiError(error).message)
  } finally {
    adding.value = false
  }
}

// --- related products from the same category ---
const { data: related } = await useFetch<ApiSuccess<ProductCardData[], PaginationMeta>>('/api/v1/products', {
  query: computed(() => ({ category: product.value.category?.slug, perPage: 5 })),
  key: computed(() => `related:${slug.value}`),
  immediate: Boolean(product.value.category),
})
const relatedProducts = computed(() => related.value?.data.filter(p => p.id !== product.value.id).slice(0, 4) ?? [])

// --- SEO ---
useSeoPage({
  title: () => product.value.seoTitle || product.value.name,
  // Written SEO text wins; otherwise build a useful one from the product's own details.
  description: () => product.value.seoDescription || metaDescription(
    product.value.shortDescription ?? product.value.name,
    `${product.value.category?.name ?? 'محصول'} دست‌دوز ${store.value.name}`,
    `— قیمت ${formatPrice(product.value.price)}.`,
    product.value.inStock ? 'موجود؛ خرید آنلاین.' : '',
  ),
  canonicalPath: () => `/products/${product.value.slug}`,
  image: () => product.value.images[0]?.sizes.large.url,
  type: 'product',
})

useHead({
  script: [{
    key: 'ld-product',
    type: 'application/ld+json',
    innerHTML: computed(() => {
      const p = product.value
      const url = new URL(`/products/${p.slug}`, appUrl).href
      const offers = p.variants.map(v => ({
        '@type': 'Offer',
        'url': url,
        'sku': v.sku ?? v.id,
        'priceCurrency': 'IRR',
        'price': v.discountPrice ?? v.price,
        'availability': v.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        'itemCondition': 'https://schema.org/NewCondition',
      }))
      return toJsonLd({
        '@context': 'https://schema.org',
        '@type': 'Product',
        'name': p.name,
        'description': p.seoDescription || p.shortDescription || p.description?.slice(0, 300) || undefined,
        'image': p.images.map(i => new URL(i.sizes.large.url, appUrl).href),
        'brand': { '@type': 'Brand', 'name': store.value.name },
        'category': p.category?.name,
        'aggregateRating': p.rating.count
          ? { '@type': 'AggregateRating', 'ratingValue': p.rating.average, 'reviewCount': p.rating.count, 'bestRating': 5, 'worstRating': 1 }
          : undefined,
        'offers': offers.length === 1 ? offers[0] : {
          '@type': 'AggregateOffer',
          'priceCurrency': 'IRR',
          'lowPrice': Math.min(...offers.map(o => o.price)),
          'highPrice': Math.max(...offers.map(o => o.price)),
          'offerCount': offers.length,
          'offers': offers,
        },
      })
    }),
  }],
})
</script>

<template>
  <div class="container-page py-8 md:py-12">
    <CatalogBreadcrumbs
      class="mb-6"
      :items="[
        { name: 'محصولات', to: '/products' },
        ...product.breadcrumbs.map(b => ({ name: b.name, to: `/products/category/${b.slug}` })),
        { name: product.name, to: `/products/${product.slug}` },
      ]"
    />

    <div class="grid gap-8 lg:grid-cols-2 lg:gap-12">
      <CatalogProductGallery :images="product.images" :name="product.name" />

      <div class="flex flex-col gap-6">
        <div>
          <NuxtLink v-if="product.category" :to="`/products/category/${product.category.slug}`" class="text-sm text-primary hover:underline">
            {{ product.category.name }}
          </NuxtLink>
          <h1 class="mt-1 text-2xl leading-snug md:text-3xl">{{ product.name }}</h1>
          <a v-if="product.rating.count" href="#reviews-title" class="mt-2 inline-flex items-center gap-2 text-sm text-muted hover:text-text">
            <UiStarRating :value="product.rating.average" :size="16" />
            {{ formatNumber(product.rating.average) }} ({{ formatNumber(product.rating.count) }} نظر)
          </a>
          <p v-if="product.shortDescription" class="mt-3 leading-8 text-muted">{{ product.shortDescription }}</p>
        </div>

        <CatalogProductPrice :price="price" :compare-at-price="compareAt" size="lg" />

        <CatalogVariantPicker v-if="product.options.length" v-model="selection" :options="product.options" :variants="product.variants" />

        <div class="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
          <p class="text-sm" :class="stock > 0 ? 'text-success' : 'text-danger'" aria-live="polite">
            <template v-if="!variant">این ترکیب موجود نیست.</template>
            <template v-else-if="stock === 0">ناموجود</template>
            <template v-else-if="stock <= 3">فقط {{ formatNumber(stock) }} عدد باقی مانده</template>
            <template v-else>موجود در انبار</template>
          </p>
          <div class="flex gap-3">
            <div class="flex h-11 items-center rounded-md border border-border" role="group" aria-label="تعداد">
              <button type="button" class="grid size-11 place-items-center text-lg disabled:opacity-40" :disabled="quantity >= Math.min(stock, 10)" aria-label="افزایش تعداد" @click="quantity++">+</button>
              <span class="w-8 text-center" aria-live="polite">{{ formatNumber(quantity) }}</span>
              <button type="button" class="grid size-11 place-items-center text-lg disabled:opacity-40" :disabled="quantity <= 1" aria-label="کاهش تعداد" @click="quantity--">−</button>
            </div>
            <UiButton class="flex-1" size="lg" :disabled="!variant || stock === 0" :loading="adding" @click="addToCart">
              <UiIcon name="cart" :size="18" />
              افزودن به سبد خرید
            </UiButton>
          </div>
          <NuxtLink v-if="cartCount" to="/cart" class="self-start text-sm text-primary hover:underline">مشاهده سبد خرید</NuxtLink>
        </div>

        <dl v-if="product.specs.length" class="divide-y divide-border rounded-lg border border-border text-sm">
          <div v-for="spec in product.specs" :key="spec.name" class="flex justify-between gap-4 px-4 py-3">
            <dt class="text-muted">{{ spec.name }}</dt>
            <dd>{{ spec.values.join('، ') }}</dd>
          </div>
        </dl>
      </div>
    </div>

    <section v-if="product.description" class="mt-12 max-w-3xl" aria-labelledby="desc-title">
      <h2 id="desc-title" class="mb-4 text-xl">توضیحات محصول</h2>
      <!-- Plain text with line breaks; never rendered as HTML. -->
      <p class="whitespace-pre-line leading-8 text-text/90">{{ product.description }}</p>
    </section>

    <ul v-if="product.tags.length" class="mt-8 flex flex-wrap gap-2" aria-label="برچسب‌ها">
      <li v-for="tag in product.tags" :key="tag.slug">
        <NuxtLink :to="{ path: '/products', query: { q: tag.name } }" class="inline-flex rounded-full bg-surface-muted px-3 py-1 text-xs text-muted hover:text-primary">
          #{{ tag.name }}
        </NuxtLink>
      </li>
    </ul>

    <CatalogProductReviews :product-slug="product.slug" />

    <section v-if="relatedProducts.length" class="mt-16" aria-labelledby="related-title">
      <h2 id="related-title" class="mb-6 text-xl">محصولات مرتبط</h2>
      <ul class="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
        <li v-for="p in relatedProducts" :key="p.id">
          <CatalogProductCard :product="p" />
        </li>
      </ul>
    </section>
  </div>
</template>
