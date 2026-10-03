<script lang="ts" setup>
import type { IconName } from './Icon.vue'

withDefaults(defineProps<{ title: string, description?: string, icon?: IconName }>(), { icon: 'box' })
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-3 px-4 py-16 text-center">
    <div class="grid size-16 place-items-center rounded-full bg-accent text-accent-fg">
      <UiIcon :name="icon" :size="28" />
    </div>
    <h3 class="text-base">{{ title }}</h3>
    <p v-if="description" class="max-w-sm text-sm text-muted">{{ description }}</p>
    <div v-if="$slots.default" class="mt-2">
      <slot />
    </div>
  </div>
</template>
