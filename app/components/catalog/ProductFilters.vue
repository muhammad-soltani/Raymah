<script lang="ts">
export interface FilterState {
  v: number[]
  /** Toman, as typed by the user. */
  minPrice?: number
  maxPrice?: number
  inStock: boolean
}
</script>

<script lang="ts" setup>
import type { FilterFacets } from '#shared/types/catalog'

const props = defineProps<{ facets: FilterFacets | null, state: FilterState }>()
const emit = defineEmits<{ change: [state: FilterState] }>()

const minPrice = ref(props.state.minPrice?.toString() ?? '')
const maxPrice = ref(props.state.maxPrice?.toString() ?? '')
watch(() => props.state, (s) => {
  minPrice.value = s.minPrice?.toString() ?? ''
  maxPrice.value = s.maxPrice?.toString() ?? ''
})

function toggleValue(id: number) {
  const v = props.state.v.includes(id) ? props.state.v.filter(x => x !== id) : [...props.state.v, id]
  emit('change', { ...props.state, v })
}

function parseToman(value: string) {
  const n = Number(toEnglishDigits(value).replace(/[,٬\s]/g, ''))
  return value.trim() && Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined
}

function applyPrice() {
  emit('change', { ...props.state, minPrice: parseToman(minPrice.value), maxPrice: parseToman(maxPrice.value) })
}

const hasActive = computed(() => props.state.v.length > 0 || props.state.inStock || props.state.minPrice !== undefined || props.state.maxPrice !== undefined)

function clearAll() {
  emit('change', { v: [], inStock: false })
}

const priceHint = computed(() => {
  const p = props.facets?.price
  return p ? `از ${formatNumber(rialToToman(p.min))} تا ${formatNumber(rialToToman(p.max))} تومان` : undefined
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h2 class="text-base">فیلترها</h2>
      <button v-if="hasActive" type="button" class="text-sm text-primary hover:underline" @click="clearAll">حذف همه</button>
    </div>

    <label class="flex cursor-pointer items-center justify-between gap-3 text-sm">
      فقط کالاهای موجود
      <input
        type="checkbox"
        class="size-4 accent-(--primary)"
        :checked="state.inStock"
        @change="emit('change', { ...state, inStock: ($event.target as HTMLInputElement).checked })"
      >
    </label>

    <fieldset class="flex flex-col gap-3">
      <legend class="mb-3 text-sm font-medium">قیمت (تومان)</legend>
      <form class="flex flex-col gap-3" @submit.prevent="applyPrice">
        <div class="grid grid-cols-2 gap-2">
          <UiInput v-model="minPrice" inputmode="numeric" placeholder="از" aria-label="حداقل قیمت به تومان" ltr @blur="applyPrice" />
          <UiInput v-model="maxPrice" inputmode="numeric" placeholder="تا" aria-label="حداکثر قیمت به تومان" ltr @blur="applyPrice" />
        </div>
        <p v-if="priceHint" class="text-xs text-muted">{{ priceHint }}</p>
      </form>
    </fieldset>

    <fieldset v-for="attr in facets?.attributes ?? []" :key="attr.attributeId" class="flex flex-col gap-2">
      <legend class="mb-2 text-sm font-medium">{{ attr.name }}</legend>
      <label v-for="value in attr.values" :key="value.id" class="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" class="size-4 accent-(--primary)" :checked="state.v.includes(value.id)" @change="toggleValue(value.id)">
        <span v-if="value.colorHex" class="size-4 rounded-full border border-border" :style="{ background: value.colorHex }" aria-hidden="true" />
        <span class="flex-1">{{ value.value }}</span>
        <span class="text-xs text-muted">{{ formatNumber(value.count) }}</span>
      </label>
    </fieldset>
  </div>
</template>
