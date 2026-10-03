<script lang="ts" setup>
/**
 * Star rating. Display mode shows a (fractional) value; with v-model it becomes an
 * accessible radio group for choosing 1–5.
 */
const props = withDefaults(defineProps<{ value?: number, size?: number, label?: string }>(), { size: 18, label: 'امتیاز' })
const model = defineModel<number>()
const interactive = computed(() => model.value !== undefined)
const shown = computed(() => (interactive.value ? model.value! : props.value ?? 0))
const name = useId()

const STAR = 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z'
</script>

<template>
  <div v-if="interactive" role="radiogroup" :aria-label="label" class="flex gap-1" dir="ltr">
    <label v-for="n in 5" :key="n" class="cursor-pointer text-warning transition-transform hover:scale-110 has-focus-visible:rounded-sm has-focus-visible:ring-2 has-focus-visible:ring-ring">
      <input v-model="model" type="radio" :name="name" :value="n" class="sr-only" :aria-label="`${formatNumber(n)} ستاره`">
      <svg :width="size + 8" :height="size + 8" viewBox="0 0 24 24" aria-hidden="true">
        <path :d="STAR" :fill="n <= shown ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
      </svg>
    </label>
  </div>
  <div v-else class="flex text-warning" dir="ltr" role="img" :aria-label="`${label}: ${formatNumber(Math.round(shown * 10) / 10)} از ۵`">
    <svg v-for="n in 5" :key="n" :width="size" :height="size" viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient :id="`${name}-${n}`">
          <stop :offset="`${Math.min(Math.max(shown - n + 1, 0), 1) * 100}%`" stop-color="currentColor" />
          <stop offset="0" stop-color="transparent" />
        </linearGradient>
      </defs>
      <path :d="STAR" :fill="`url(#${name}-${n})`" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
    </svg>
  </div>
</template>
