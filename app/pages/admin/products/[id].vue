<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AdminProduct } from '#shared/types/catalog'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const route = useRoute()
const { data, error } = await useFetch<ApiSuccess<AdminProduct>>(() => `/api/v1/admin/products/${route.params.id}`)
if (error.value || !data.value) throw createError({ statusCode: 404, fatal: true })

useSeoMeta({ title: () => `ویرایش ${data.value?.data.name ?? 'محصول'}`, robots: 'noindex' })

// Re-mount the editor with fresh server data after each save (new variant ids, normalized slug…).
const version = ref(0)
function onSaved(product: AdminProduct) {
  data.value = { data: product }
  version.value++
}
</script>

<template>
  <div>
    <AdminPageHeader :title="data!.data.name" back="/admin/products" />
    <AdminProductEditor :key="version" :product="data!.data" @saved="onSaved" />
  </div>
</template>
