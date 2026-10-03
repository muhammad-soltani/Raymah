<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { BlogPostCard, BlogPostDetail } from '#shared/types/content'

const route = useRoute()
const slug = computed(() => String(route.params.slug))
const store = useStoreConfig()
const appUrl = useRuntimeConfig().public.appUrl

const { data, error } = await useFetch<ApiSuccess<{ post: BlogPostDetail, related: BlogPostCard[] }>>(
  () => `/api/v1/blog/${encodeURIComponent(slug.value)}`,
  { key: computed(() => `post:${slug.value}`) },
)
if (error.value || !data.value) throw createError({ statusCode: 404, statusMessage: 'Post not found', fatal: true })
const post = computed(() => data.value!.data.post)
const related = computed(() => data.value!.data.related)

useSeoPage({
  title: () => post.value.seoTitle || post.value.title,
  description: () => post.value.seoDescription || post.value.excerpt,
  canonicalPath: () => `/blog/${post.value.slug}`,
  image: () => post.value.cover?.sizes.large.url,
  type: 'article',
})
useSeoMeta({
  articlePublishedTime: () => post.value.publishedAt,
  articleModifiedTime: () => post.value.updatedAt,
})

useHead({
  script: [{
    key: 'ld-article',
    type: 'application/ld+json',
    innerHTML: computed(() => toJsonLd({
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      'headline': post.value.title,
      'description': post.value.seoDescription || post.value.excerpt || undefined,
      'image': post.value.cover ? [new URL(post.value.cover.sizes.large.url, appUrl).href] : undefined,
      'datePublished': post.value.publishedAt,
      'dateModified': post.value.updatedAt,
      'author': post.value.authorName ? { '@type': 'Person', 'name': post.value.authorName } : { '@type': 'Organization', 'name': store.value.name },
      'publisher': { '@type': 'Organization', 'name': store.value.name, 'logo': { '@type': 'ImageObject', 'url': new URL(store.value.logo, appUrl).href } },
      'mainEntityOfPage': new URL(`/blog/${post.value.slug}`, appUrl).href,
      'inLanguage': 'fa-IR',
    })),
  }],
})
</script>

<template>
  <div class="container-page py-8 md:py-12">
    <CatalogBreadcrumbs
      class="mb-6"
      :items="[
        { name: 'وبلاگ', to: '/blog' },
        ...(post.category ? [{ name: post.category.name, to: `/blog/category/${post.category.slug}` }] : []),
        { name: post.title, to: `/blog/${post.slug}` },
      ]"
    />

    <article class="mx-auto max-w-3xl">
      <header class="mb-8">
        <NuxtLink v-if="post.category" :to="`/blog/category/${post.category.slug}`" class="text-sm text-primary hover:underline">{{ post.category.name }}</NuxtLink>
        <h1 class="mt-2 text-3xl leading-snug md:text-4xl md:leading-snug">{{ post.title }}</h1>
        <p class="mt-4 text-sm text-muted">
          <template v-if="post.authorName">{{ post.authorName }} · </template>
          <time :datetime="post.publishedAt">{{ formatDate(post.publishedAt) }}</time>
          · {{ formatNumber(post.readingMinutes) }} دقیقه مطالعه
        </p>
      </header>

      <CatalogMediaImage
        v-if="post.cover"
        :media="post.cover"
        size="large"
        sizes="(min-width: 768px) 768px, 100vw"
        priority
        class="mb-10 aspect-[16/9] w-full rounded-xl object-cover"
      />

      <!-- Server-rendered from Markdown with raw HTML disabled (see server/services/markdown.ts). -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="prose" v-html="post.contentHtml" />

      <ul v-if="post.tags.length" class="mt-10 flex flex-wrap gap-2" aria-label="برچسب‌ها">
        <li v-for="t in post.tags" :key="t.slug">
          <NuxtLink :to="{ path: '/blog', query: { tag: t.slug } }" class="inline-flex rounded-full bg-surface-muted px-3 py-1 text-xs text-muted hover:text-primary">#{{ t.name }}</NuxtLink>
        </li>
      </ul>
    </article>

    <section v-if="related.length" class="mt-16" aria-labelledby="related-posts">
      <h2 id="related-posts" class="mb-6 text-xl">مطالب مرتبط</h2>
      <ul class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <li v-for="p in related" :key="p.id"><BlogPostCard :post="p" heading-level="h3" /></li>
      </ul>
    </section>
  </div>
</template>
