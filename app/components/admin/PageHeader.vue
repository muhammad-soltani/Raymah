<script lang="ts" setup>
defineProps<{ title: string, description?: string, back?: string }>()
</script>

<template>
  <header class="mb-6 flex flex-wrap items-center justify-between gap-4">
    <div class="flex items-center gap-3">
      <NuxtLink v-if="back" :to="back" class="grid size-9 place-items-center rounded-md border border-border bg-surface text-muted hover:text-text" aria-label="بازگشت">
        <UiIcon name="chevronRight" :size="18" />
      </NuxtLink>
      <div>
        <h1 class="text-2xl">{{ title }}</h1>
        <p v-if="description" class="mt-1 text-sm text-muted">{{ description }}</p>
      </div>
    </div>
    <div v-if="$slots.default" class="flex flex-wrap gap-2">
      <slot />
    </div>
  </header>
</template>
