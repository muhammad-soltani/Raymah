<script lang="ts" setup>
/** Visible breadcrumb trail plus schema.org BreadcrumbList for search engines. */
const props = defineProps<{ items: { name: string, to: string }[] }>()

const appUrl = useRuntimeConfig().public.appUrl
const all = computed(() => [{ name: 'خانه', to: '/' }, ...props.items])

useHead({
  script: [{
    key: 'ld-breadcrumbs',
    type: 'application/ld+json',
    innerHTML: computed(() => toJsonLd({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      'itemListElement': all.value.map((item, i) => ({
        '@type': 'ListItem',
        'position': i + 1,
        'name': item.name,
        'item': new URL(item.to, appUrl).href,
      })),
    })),
  }],
})
</script>

<template>
  <nav aria-label="مسیر صفحه" class="text-sm text-muted">
    <ol class="flex flex-wrap items-center gap-1">
      <li v-for="(item, i) in all" :key="item.to" class="flex items-center gap-1">
        <UiIcon v-if="i > 0" name="chevronLeft" :size="14" class="opacity-60" />
        <NuxtLink v-if="i < all.length - 1" :to="item.to" class="hover:text-primary">{{ item.name }}</NuxtLink>
        <span v-else aria-current="page" class="text-text">{{ item.name }}</span>
      </li>
    </ol>
  </nav>
</template>
