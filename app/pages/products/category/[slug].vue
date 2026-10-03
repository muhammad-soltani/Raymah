<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { CategoryPage } from '#shared/types/catalog'

const route = useRoute()
const slug = computed(() => String(route.params.slug))

const { data, error } = await useFetch<ApiSuccess<CategoryPage>>(() => `/api/v1/categories/${encodeURIComponent(slug.value)}`, {
  key: computed(() => `category:${slug.value}`),
})
if (error.value || !data.value) {
  throw createError({ statusCode: 404, statusMessage: 'Category not found', fatal: true })
}
</script>

<template>
  <CatalogListing :key="slug" :category="data!.data" />
</template>
