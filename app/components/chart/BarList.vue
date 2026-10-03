<script lang="ts" setup>
/** Ranked horizontal bars (magnitude by category): one hue, value text in ink, label beside each bar. */
const props = defineProps<{
  items: { key: string, label: string, value: number, to?: string }[]
  format?: (value: number) => string
  emptyText?: string
}>()
const max = computed(() => Math.max(...props.items.map(i => i.value), 1))
const fmt = (v: number) => (props.format ? props.format(v) : formatNumber(v))
</script>

<template>
  <p v-if="!items.length" class="py-6 text-center text-sm text-muted">{{ emptyText ?? 'داده‌ای برای نمایش نیست.' }}</p>
  <ul v-else class="flex flex-col gap-3">
    <li v-for="item in items" :key="item.key" class="flex flex-col gap-1">
      <div class="flex items-baseline justify-between gap-3 text-sm">
        <NuxtLink v-if="item.to" :to="item.to" class="truncate hover:text-primary">{{ item.label }}</NuxtLink>
        <span v-else class="truncate">{{ item.label }}</span>
        <span class="shrink-0 tabular-nums text-muted">{{ fmt(item.value) }}</span>
      </div>
      <div class="h-2 rounded-full bg-chart-grid" aria-hidden="true">
        <div class="h-full rounded-full bg-chart-1" :style="{ width: `${Math.max((item.value / max) * 100, item.value > 0 ? 2 : 0)}%` }" />
      </div>
    </li>
  </ul>
</template>
