<script lang="ts" setup>
const route = useRoute()
const slug = computed(() => String(route.params.slug))
</script>

<template>
  <BlogListing :key="slug" :category-slug="slug" />
</template>
