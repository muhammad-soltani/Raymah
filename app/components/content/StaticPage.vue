<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { PageData } from '#shared/types/content'

/** Renders an admin-editable page (Admin → Pages). The default slot is shown while the page has no content yet. */
const props = defineProps<{ slug: string, path: string }>()

const { data, error } = await useFetch<ApiSuccess<PageData>>(() => `/api/v1/pages/${encodeURIComponent(props.slug)}`, { key: `page:${props.slug}` })
if (error.value || !data.value) throw createError({ statusCode: 404, fatal: true })
const page = computed(() => data.value!.data)

useSeoPage({
  title: () => page.value.seoTitle || page.value.title,
  description: () => page.value.seoDescription,
  canonicalPath: () => props.path,
})
</script>

<template>
  <div class="container-page py-8 md:py-12">
    <CatalogBreadcrumbs class="mb-6" :items="[{ name: page.title, to: path }]" />
    <article class="mx-auto max-w-3xl">
      <h1 class="mb-8 text-3xl md:text-4xl">{{ page.title }}</h1>
      <!-- Server-rendered from Markdown with raw HTML disabled. -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div v-if="page.contentHtml.trim()" class="prose" v-html="page.contentHtml" />
      <slot v-else />
    </article>
  </div>
</template>
