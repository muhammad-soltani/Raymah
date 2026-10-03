<script lang="ts" setup>
withDefaults(defineProps<{ as?: string, padded?: boolean }>(), { as: 'div', padded: true })
</script>

<template>
  <component :is="as" class="rounded-lg border border-border bg-surface shadow-card" :class="padded && 'p-5 md:p-6'">
    <slot />
  </component>
</template>
