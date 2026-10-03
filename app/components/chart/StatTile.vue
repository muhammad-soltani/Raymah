<script lang="ts" setup>
/** Stat tile: label · value · optional sub-line. Large values use proportional figures. */
defineProps<{ label: string, value: string, sub?: string, to?: string }>()
</script>

<template>
  <component :is="to ? resolveComponent('NuxtLink') : 'div'" :to="to" class="flex flex-col gap-1 rounded-lg border border-border bg-surface p-4 shadow-card md:p-5" :class="to && 'transition-colors hover:border-primary/40'">
    <span class="text-sm text-muted">{{ label }}</span>
    <span class="text-2xl font-bold md:text-3xl">{{ value }}</span>
    <span v-if="sub" class="text-xs text-muted">{{ sub }}</span>
  </component>
</template>
