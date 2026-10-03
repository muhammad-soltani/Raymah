<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { CategoryPage, FilterFacets, ProductCardData } from '#shared/types/catalog'
import type { ProductSort } from '#shared/schemas/catalog'
import type { FilterState } from './ProductFilters.vue'

/**
 * Product listing driven entirely by the URL query (?q, ?sort, ?v, ?minPrice, ?maxPrice, ?inStock, ?page),
 * so every filtered view is shareable and server-rendered.
 */
const props = defineProps<{ category?: CategoryPage | null }>()

const route = useRoute()
const router = useRouter()
const store = useStoreConfig()

const PER_PAGE = 24
const sortOptions: { value: ProductSort, label: string }[] = [
  { value: 'newest', label: 'جدیدترین' },
  { value: 'price_asc', label: 'ارزان‌ترین' },
  { value: 'price_desc', label: 'گران‌ترین' },
  { value: 'in_stock', label: 'موجودها اول' },
]

const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
const toman = (v: unknown) => {
  const n = Number(str(v))
  return str(v) && Number.isFinite(n) && n >= 0 ? n : undefined
}

const q = computed(() => str(route.query.q)?.trim() || undefined)
const sort = computed<ProductSort>(() => sortOptions.find(o => o.value === route.query.sort)?.value ?? 'newest')
const page = computed(() => Math.max(1, Number(str(route.query.page)) || 1))
const filters = computed<FilterState>(() => ({
  v: (str(route.query.v) ?? '').split(',').map(Number).filter(n => n > 0),
  minPrice: toman(route.query.minPrice),
  maxPrice: toman(route.query.maxPrice),
  inStock: route.query.inStock === '1',
}))

// UI works in Toman; the API takes Rial.
const apiQuery = computed(() => ({
  category: props.category?.slug,
  q: q.value,
  sort: sort.value,
  page: page.value,
  perPage: PER_PAGE,
  v: filters.value.v.length ? filters.value.v.join(',') : undefined,
  minPrice: filters.value.minPrice !== undefined ? filters.value.minPrice * 10 : undefined,
  maxPrice: filters.value.maxPrice !== undefined ? filters.value.maxPrice * 10 : undefined,
  inStock: filters.value.inStock ? '1' : undefined,
}))

const { data, status, refresh } = await useFetch<ApiSuccess<ProductCardData[], PaginationMeta>>('/api/v1/products', {
  query: apiQuery,
  key: computed(() => `products:${JSON.stringify(apiQuery.value)}`),
})
const { data: facets } = await useFetch<ApiSuccess<FilterFacets>>('/api/v1/product-filters', {
  query: computed(() => ({ category: props.category?.slug })),
  key: `facets:${props.category?.slug ?? 'all'}`,
})

function updateQuery(patch: Record<string, string | number | undefined>, resetPage = true) {
  const next: Record<string, string> = {}
  const merged = { ...route.query, ...(resetPage ? { page: undefined } : {}), ...patch }
  for (const [key, value] of Object.entries(merged)) {
    if (value !== undefined && value !== null && value !== '') next[key] = String(value)
  }
  router.push({ query: next })
}

function onFilters(state: FilterState) {
  updateQuery({
    v: state.v.length ? state.v.join(',') : undefined,
    minPrice: state.minPrice,
    maxPrice: state.maxPrice,
    inStock: state.inStock ? '1' : undefined,
  })
  filtersOpen.value = false
}

const searchInput = ref(q.value ?? '')
watch(q, v => (searchInput.value = v ?? ''))
function onSearch() {
  updateQuery({ q: searchInput.value.trim() || undefined })
}

function onPage(p: number) {
  updateQuery({ page: p > 1 ? p : undefined }, false)
  if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' })
}

const filtersOpen = ref(false)
const activeFilterCount = computed(() => filters.value.v.length + (filters.value.inStock ? 1 : 0)
  + (filters.value.minPrice !== undefined || filters.value.maxPrice !== undefined ? 1 : 0))

// --- SEO: filtered/sorted/search views are noindex with a canonical to the clean listing ---
const basePath = computed(() => (props.category ? `/products/category/${props.category.slug}` : '/products'))
const isFiltered = computed(() => Boolean(q.value || route.query.sort || filters.value.v.length || filters.value.inStock
  || filters.value.minPrice !== undefined || filters.value.maxPrice !== undefined))
const title = computed(() => {
  if (q.value) return `جستجوی «${q.value}»`
  const name = props.category?.seoTitle || props.category?.name || 'محصولات'
  return page.value > 1 ? `${name} — صفحه ${formatNumber(page.value)}` : name
})
useSeoPage({
  title,
  description: () => props.category
    ? props.category.seoDescription || metaDescription(props.category.description, `خرید ${props.category.name} دست‌دوز از ${store.value.name}.`, store.value.seo.defaultDescription)
    : metaDescription(`همه محصولات دست‌دوز ${store.value.name}.`, store.value.seo.defaultDescription),
  canonicalPath: () => (isFiltered.value || page.value === 1 ? basePath.value : `${basePath.value}?page=${page.value}`),
  noindex: isFiltered,
  image: () => props.category?.image?.sizes.large.url,
})

const heading = computed(() => props.category?.name ?? 'همه محصولات')
const total = computed(() => data.value?.meta?.total ?? 0)
</script>

<template>
  <div class="container-page py-8 md:py-12">
    <CatalogBreadcrumbs
      class="mb-4"
      :items="category
        ? [{ name: 'محصولات', to: '/products' }, ...category.breadcrumbs.map(b => ({ name: b.name, to: `/products/category/${b.slug}` }))]
        : [{ name: 'محصولات', to: '/products' }]"
    />

    <header class="mb-6 flex flex-col gap-4 md:mb-8">
      <div>
        <h1 class="text-2xl md:text-3xl">{{ heading }}</h1>
        <p v-if="category?.description" class="mt-2 max-w-2xl text-sm leading-7 text-muted">{{ category.description }}</p>
      </div>
      <ul v-if="category?.children.length" class="flex flex-wrap gap-2" aria-label="زیردسته‌ها">
        <li v-for="child in category.children" :key="child.id">
          <NuxtLink :to="`/products/category/${child.slug}`" class="inline-flex rounded-full border border-border bg-surface px-4 py-1.5 text-sm hover:border-primary hover:text-primary">
            {{ child.name }}
          </NuxtLink>
        </li>
      </ul>
    </header>

    <div class="grid gap-8 lg:grid-cols-[15rem_1fr]">
      <aside class="hidden lg:block" aria-label="فیلتر محصولات">
        <div class="sticky top-28">
          <CatalogProductFilters :facets="facets?.data ?? null" :state="filters" @change="onFilters" />
        </div>
      </aside>

      <section aria-labelledby="results-title" class="min-w-0">
        <h2 id="results-title" class="sr-only">فهرست محصولات</h2>
        <div class="mb-5 flex flex-wrap items-center gap-3">
          <form role="search" class="relative min-w-0 flex-1 basis-60" @submit.prevent="onSearch">
            <label for="catalog-search" class="sr-only">جستجو در محصولات</label>
            <input
              id="catalog-search"
              v-model="searchInput"
              type="search"
              placeholder="جستجو در محصولات…"
              class="h-11 w-full rounded-md border border-border bg-surface pe-3 ps-10 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
            <button type="submit" class="absolute inset-y-0 start-0 grid w-10 place-items-center text-muted" aria-label="جستجو">
              <UiIcon name="search" :size="18" />
            </button>
          </form>
          <UiButton variant="secondary" class="lg:hidden" @click="filtersOpen = true">
            فیلترها
            <UiBadge v-if="activeFilterCount" tone="primary">{{ formatNumber(activeFilterCount) }}</UiBadge>
          </UiButton>
          <div class="w-40">
            <UiSelect
              :model-value="sort"
              :options="sortOptions"
              aria-label="مرتب‌سازی"
              @update:model-value="v => updateQuery({ sort: v === 'newest' ? undefined : v })"
            />
          </div>
        </div>

        <p class="mb-4 text-sm text-muted" aria-live="polite">
          <template v-if="status !== 'pending'">{{ formatNumber(total) }} محصول</template>
        </p>

        <UiErrorState v-if="status === 'error'" @retry="refresh()" />
        <div v-else-if="status === 'pending' && !data" class="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5 xl:grid-cols-4">
          <UiSkeleton v-for="i in 8" :key="i" class="aspect-[3/4]" />
        </div>
        <UiCard v-else-if="!data?.data.length">
          <UiEmptyState
            icon="search"
            :title="q ? `محصولی برای «${q}» پیدا نشد` : 'محصولی پیدا نشد'"
            :description="isFiltered ? 'فیلترها یا عبارت جستجو را تغییر دهید.' : 'به‌زودی محصولات جدید اضافه می‌شوند.'"
          >
            <UiButton v-if="isFiltered" variant="secondary" :to="basePath">نمایش همه</UiButton>
          </UiEmptyState>
        </UiCard>
        <ul v-else class="grid grid-cols-2 gap-3 transition-opacity md:grid-cols-3 md:gap-5 xl:grid-cols-4" :class="status === 'pending' && 'opacity-60'">
          <li v-for="(product, i) in data.data" :key="product.id">
            <CatalogProductCard :product="product" :priority="i < 4" />
          </li>
        </ul>

        <UiPagination v-if="data?.meta" class="mt-10" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="onPage" />
      </section>
    </div>

    <UiModal v-model:open="filtersOpen" title="فیلتر محصولات">
      <CatalogProductFilters :facets="facets?.data ?? null" :state="filters" @change="onFilters" />
    </UiModal>
  </div>
</template>
