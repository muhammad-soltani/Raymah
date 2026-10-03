<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { BlogCategory, BlogPostCard } from '#shared/types/content'

const props = defineProps<{ categorySlug?: string }>()
const route = useRoute()
const router = useRouter()
const page = computed(() => Math.max(1, Number(route.query.page) || 1))
const tag = computed(() => (typeof route.query.tag === 'string' ? route.query.tag : undefined))

const [{ data, status, error, refresh }, { data: categories }] = await Promise.all([
  useFetch<ApiSuccess<BlogPostCard[], PaginationMeta & { category: BlogCategory | null }>>('/api/v1/blog', {
    query: computed(() => ({ category: props.categorySlug, tag: tag.value, page: page.value })),
    key: computed(() => `blog:${props.categorySlug ?? ''}:${tag.value ?? ''}:${page.value}`),
  }),
  useFetch<ApiSuccess<BlogCategory[]>>('/api/v1/blog/categories', { key: 'blog-categories' }),
])
if (props.categorySlug && error.value?.statusCode === 404) throw createError({ statusCode: 404, fatal: true })

const category = computed(() => data.value?.meta?.category ?? null)
const basePath = computed(() => (props.categorySlug ? `/blog/category/${props.categorySlug}` : '/blog'))

useSeoPage({
  title: () => {
    const name = category.value?.name ? `${category.value.name} — وبلاگ` : 'وبلاگ'
    return page.value > 1 ? `${name} — صفحه ${formatNumber(page.value)}` : name
  },
  description: () => category.value?.description ?? 'نکته‌ها، آموزش‌ها و داستان‌های پشت صحنه محصولات دست‌دوز.',
  canonicalPath: () => (page.value > 1 ? `${basePath.value}?page=${page.value}` : basePath.value),
  noindex: () => Boolean(tag.value),
})

function onPage(p: number) {
  router.push({ query: { ...route.query, page: p > 1 ? p : undefined } })
  if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <div class="container-page py-8 md:py-12">
    <CatalogBreadcrumbs
      class="mb-4"
      :items="category ? [{ name: 'وبلاگ', to: '/blog' }, { name: category.name, to: basePath }] : [{ name: 'وبلاگ', to: '/blog' }]"
    />
    <header class="mb-8">
      <h1 class="text-2xl md:text-3xl">{{ category?.name ?? 'وبلاگ' }}</h1>
      <p class="mt-2 max-w-2xl text-sm leading-7 text-muted">{{ category?.description ?? 'نکته‌ها، آموزش‌ها و داستان‌های پشت صحنه محصولات دست‌دوز.' }}</p>
      <p v-if="tag" class="mt-3 text-sm">برچسب: <UiBadge tone="primary">#{{ tag }}</UiBadge> <NuxtLink :to="basePath" class="ms-2 text-primary hover:underline">حذف</NuxtLink></p>
      <ul v-if="categories?.data.some(c => c.postCount)" class="mt-5 flex flex-wrap gap-2" aria-label="دسته‌های وبلاگ">
        <li>
          <NuxtLink to="/blog" class="inline-flex rounded-full border px-4 py-1.5 text-sm" :class="!categorySlug ? 'border-primary bg-accent text-accent-fg' : 'border-border hover:border-primary'">همه</NuxtLink>
        </li>
        <li v-for="c in categories.data.filter(x => x.postCount)" :key="c.id">
          <NuxtLink :to="`/blog/category/${c.slug}`" class="inline-flex rounded-full border px-4 py-1.5 text-sm" :class="c.slug === categorySlug ? 'border-primary bg-accent text-accent-fg' : 'border-border hover:border-primary'">
            {{ c.name }}
          </NuxtLink>
        </li>
      </ul>
    </header>

    <UiErrorState v-if="status === 'error'" @retry="refresh()" />
    <UiCard v-else-if="data && !data.data.length">
      <UiEmptyState icon="sparkle" title="هنوز مطلبی منتشر نشده" description="به‌زودی نوشته‌های تازه‌ای اینجا می‌بینید." />
    </UiCard>
    <ul v-else-if="data" class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      <li v-for="(post, i) in data.data" :key="post.id">
        <BlogPostCard :post="post" :priority="i < 3" />
      </li>
    </ul>
    <UiPagination v-if="data?.meta" class="mt-10" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="onPage" />
  </div>
</template>
