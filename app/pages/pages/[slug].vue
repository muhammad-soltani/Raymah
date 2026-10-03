<script lang="ts" setup>
const route = useRoute()
const slug = computed(() => String(route.params.slug))
// The About page has its own address.
if (slug.value === 'about') await navigateTo('/about', { redirectCode: 301 })
</script>

<template>
  <ContentStaticPage :key="slug" :slug="slug" :path="`/pages/${slug}`">
    <p class="text-muted">محتوای این صفحه به‌زودی اضافه می‌شود.</p>
  </ContentStaticPage>
</template>
