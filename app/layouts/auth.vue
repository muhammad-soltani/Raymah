<script lang="ts" setup>
const store = useStoreConfig()
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-linear-to-b from-accent/50 to-bg">
    <header class="container-page flex h-16 items-center justify-between">
      <NuxtLink to="/" class="flex items-center gap-2" :aria-label="`${store.name} — صفحه اصلی`">
        <img :src="store.logoSmall" alt="" width="36" height="36" class="size-9 rounded-md object-cover">
        <span class="font-bold text-primary">{{ store.name }}</span>
      </NuxtLink>
      <LayoutThemeToggle />
    </header>
    <main id="main" class="flex flex-1 items-start justify-center px-4 pb-16 pt-6 md:items-center md:pt-0">
      <div class="w-full max-w-md">
        <slot />
      </div>
    </main>
  </div>
</template>
