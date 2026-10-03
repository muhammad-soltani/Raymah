<script lang="ts" setup>
const props = defineProps<{ page: number, perPage: number, total: number }>()
const emit = defineEmits<{ change: [page: number] }>()

const pageCount = computed(() => Math.max(1, Math.ceil(props.total / props.perPage)))

/** Current page ±1, plus first/last, with gaps marked as null. */
const pages = computed(() => {
  const set = new Set([1, pageCount.value, props.page - 1, props.page, props.page + 1])
  const sorted = [...set].filter(p => p >= 1 && p <= pageCount.value).sort((a, b) => a - b)
  const result: (number | null)[] = []
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1]! > 1) result.push(null)
    result.push(p)
  })
  return result
})

function go(p: number) {
  if (p >= 1 && p <= pageCount.value && p !== props.page) emit('change', p)
}
</script>

<template>
  <nav v-if="pageCount > 1" aria-label="صفحه‌بندی" class="flex items-center justify-center gap-1">
    <button
      type="button"
      class="grid size-10 place-items-center rounded-md text-muted hover:bg-surface-muted disabled:opacity-40"
      :disabled="page <= 1"
      aria-label="صفحه قبل"
      @click="go(page - 1)"
    >
      <UiIcon name="chevronRight" />
    </button>
    <template v-for="(p, i) in pages" :key="p ?? `gap-${i}`">
      <span v-if="p === null" class="px-1 text-muted">…</span>
      <button
        v-else
        type="button"
        class="size-10 rounded-md text-sm transition-colors"
        :class="p === page ? 'bg-primary text-primary-fg' : 'text-text hover:bg-surface-muted'"
        :aria-current="p === page ? 'page' : undefined"
        @click="go(p)"
      >
        {{ formatNumber(p) }}
      </button>
    </template>
    <button
      type="button"
      class="grid size-10 place-items-center rounded-md text-muted hover:bg-surface-muted disabled:opacity-40"
      :disabled="page >= pageCount"
      aria-label="صفحه بعد"
      @click="go(page + 1)"
    >
      <UiIcon name="chevronLeft" />
    </button>
  </nav>
</template>
