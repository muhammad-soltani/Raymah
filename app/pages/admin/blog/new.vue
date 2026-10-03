<script lang="ts" setup>
import type { AdminBlogPost } from '#shared/types/content'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'مطلب جدید', robots: 'noindex' })

function onSaved(post: AdminBlogPost) {
  navigateTo(`/admin/blog/${post.id}`, { replace: true })
}
</script>

<template>
  <div>
    <AdminPageHeader title="مطلب جدید" back="/admin/blog" />
    <AdminPostEditor @saved="onSaved" />
  </div>
</template>
