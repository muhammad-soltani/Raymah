<script lang="ts" setup>
import type { ProductOption, ProductVariantData } from '#shared/types/catalog'

/** One radio group per option (e.g. color, size). Emits the matching variant (or null). */
const props = defineProps<{ options: ProductOption[], variants: ProductVariantData[] }>()
const selected = defineModel<Record<number, number>>({ required: true })

/** A value is selectable if some in-stock variant has it together with the other current choices. */
function isAvailable(attributeId: number, valueId: number) {
  const wanted = { ...selected.value, [attributeId]: valueId }
  return props.variants.some(v => v.stock > 0 && Object.values(wanted).every(id => v.attributeValueIds.includes(id)))
}

function choose(attributeId: number, valueId: number) {
  selected.value = { ...selected.value, [attributeId]: valueId }
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <fieldset v-for="opt in options" :key="opt.attributeId">
      <legend class="mb-2 text-sm">
        {{ opt.name }}:
        <span class="font-medium">{{ opt.values.find(v => v.id === selected[opt.attributeId])?.value ?? 'انتخاب کنید' }}</span>
      </legend>
      <div class="flex flex-wrap gap-2">
        <label
          v-for="value in opt.values"
          :key="value.id"
          class="relative flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring"
          :class="[
            selected[opt.attributeId] === value.id ? 'border-primary bg-accent text-accent-fg' : 'border-border hover:border-primary/50',
            !isAvailable(opt.attributeId, value.id) && 'text-muted line-through decoration-1',
          ]"
        >
          <input
            type="radio"
            class="sr-only"
            :name="`option-${opt.attributeId}`"
            :value="value.id"
            :checked="selected[opt.attributeId] === value.id"
            @change="choose(opt.attributeId, value.id)"
          >
          <span v-if="value.colorHex" class="size-4 rounded-full border border-border" :style="{ background: value.colorHex }" aria-hidden="true" />
          {{ value.value }}
          <span v-if="!isAvailable(opt.attributeId, value.id)" class="sr-only">(ناموجود)</span>
        </label>
      </div>
    </fieldset>
  </div>
</template>
