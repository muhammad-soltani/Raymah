<script lang="ts" setup>
const store = useStoreConfig()

// Store brand colors become CSS variables, so rebranding needs no rebuild.
useHead({
  // Store name comes from Settings, so the title suffix follows it without a rebuild.
  titleTemplate: title => (title ? `${title} | ${store.value.name}` : store.value.name),
  meta: [{ key: 'theme-color', name: 'theme-color', content: () => store.value.theme.primaryColor }],
  style: [{
    key: 'brand-colors',
    innerHTML: computed(() => `:root{--brand-primary:${store.value.theme.primaryColor};--brand-secondary:${store.value.theme.secondaryColor};--brand-accent:${store.value.theme.accentColor}}`),
  }],
})

useSeoMeta({
  description: () => store.value.seo.defaultDescription,
  ogSiteName: () => store.value.name,
  ogLocale: 'fa_IR',
  ogType: 'website',
  twitterCard: 'summary_large_image',
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <UiToaster />
</template>
