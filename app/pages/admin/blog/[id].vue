<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AdminBlogPost } from '#shared/types/content'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const route = useRoute()
const { data, error } = await useFetch<ApiSuccess<AdminBlogPost>>(() => `/api/v1/admin/blog/posts/${route.params.id}`)
if (error.value || !data.value) throw createError({ statusCode: 404, fatal: true })
useSeoMeta({ title: () => `ویرایش ${data.value?.data.title ?? ''}`, robots: 'noindex' })

const version = ref(0)
function onSaved(post: AdminBlogPost) {
  data.value = { data: post }
  version.value++
}
</script>

<template>
  <div>
    <AdminPageHeader :title="data!.data.title" back="/admin/blog" />
    <AdminPostEditor :key="version" :post="data!.data" @saved="onSaved" />
  </div>
</template>
