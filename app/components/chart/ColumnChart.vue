<script lang="ts" setup>
/**
 * Single-series column chart (time on the horizontal axis, RTL: oldest on the right).
 * One validated hue, no legend (the title names the series), hairline grid on clean ticks,
 * only the peak is labelled, hover tooltip per column, and a table view for accessibility.
 */
const props = withDefaults(defineProps<{
  title: string
  points: { key: string, label: string, value: number }[]
  /** Formats values for ticks, tooltip and table. */
  format: (value: number) => string
  height?: number
}>(), { height: 220 })

const showTable = ref(false)
const hovered = ref<number | null>(null)

/** Rounds the axis top up to a clean number (1, 2, 2.5, 5 × 10ⁿ) with 4 intervals. */
const ticks = computed(() => {
  const max = Math.max(...props.points.map(p => p.value), 0)
  if (max === 0) return [0, 1, 2, 3, 4]
  const rough = max / 4
  const pow = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(s => s >= rough)!
  return [0, 1, 2, 3, 4].map(i => i * step)
})
const top = computed(() => ticks.value.at(-1)!)
const peakIndex = computed(() => {
  let best = -1
  props.points.forEach((p, i) => { if (p.value > 0 && (best < 0 || p.value > props.points[best]!.value)) best = i })
  return best
})
const total = computed(() => props.points.reduce((s, p) => s + p.value, 0))
// Label every Nth column so the axis never crowds.
const labelEvery = computed(() => Math.max(1, Math.ceil(props.points.length / 8)))
</script>

<template>
  <figure class="flex flex-col gap-3">
    <figcaption class="flex flex-wrap items-center justify-between gap-2">
      <span class="text-sm font-medium">{{ title }}</span>
      <button type="button" class="text-xs text-primary hover:underline" :aria-pressed="showTable" @click="showTable = !showTable">
        {{ showTable ? 'نمایش نمودار' : 'نمایش جدول' }}
      </button>
    </figcaption>

    <div v-if="!showTable" class="relative" :style="{ height: `${height}px` }" role="img" :aria-label="`${title}، مجموع ${format(total)}`">
      <!-- grid + tick labels (recessive) -->
      <div class="absolute inset-0 inset-s-14 flex flex-col-reverse justify-between pb-6" aria-hidden="true">
        <div v-for="t in ticks" :key="t" class="relative border-t border-chart-grid">
          <span class="absolute -top-2.5 -start-14 w-12 text-end text-[10px] tabular-nums text-muted">{{ format(t) }}</span>
        </div>
      </div>

      <!-- columns -->
      <div class="absolute inset-0 inset-s-14 flex items-end gap-0.5 pb-6" @mouseleave="hovered = null">
        <div
          v-for="(p, i) in points"
          :key="p.key"
          class="relative flex h-full flex-1 flex-col items-center justify-end"
          @mouseenter="hovered = i"
        >
          <span
            v-if="i === peakIndex"
            class="absolute whitespace-nowrap text-[10px] font-medium text-text"
            :style="{ bottom: `calc(${(p.value / top) * 100}% + 4px)` }"
          >{{ format(p.value) }}</span>
          <div
            class="w-full max-w-6 rounded-t-[4px] bg-chart-1 transition-opacity"
            :class="hovered !== null && hovered !== i && 'opacity-50'"
            :style="{ height: `${(p.value / top) * 100}%`, minHeight: p.value > 0 ? '2px' : '0' }"
          />
          <span v-if="i % labelEvery === 0" class="absolute -bottom-5 whitespace-nowrap text-[10px] text-muted">{{ p.label }}</span>

          <div
            v-if="hovered === i"
            class="pointer-events-none absolute z-10 whitespace-nowrap rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs shadow-pop"
            :style="{ bottom: `calc(${Math.min((p.value / top) * 100, 80)}% + 12px)` }"
            role="tooltip"
          >
            <p class="text-muted">{{ p.label }}</p>
            <p class="font-medium">{{ format(p.value) }}</p>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="max-h-72 overflow-y-auto rounded-md border border-border">
      <table class="w-full text-sm">
        <caption class="sr-only">{{ title }}</caption>
        <thead class="sticky top-0 bg-surface-muted text-muted"><tr><th scope="col" class="px-3 py-2 text-start font-medium">تاریخ</th><th scope="col" class="px-3 py-2 text-start font-medium">مقدار</th></tr></thead>
        <tbody class="divide-y divide-border">
          <tr v-for="p in points" :key="p.key"><td class="px-3 py-1.5">{{ p.label }}</td><td class="px-3 py-1.5 tabular-nums">{{ format(p.value) }}</td></tr>
        </tbody>
      </table>
    </div>
  </figure>
</template>
