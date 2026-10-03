<script lang="ts" setup>
const props = withDefaults(defineProps<{
  price: number
  compareAtPrice?: number | null
  /** Prefix "from" for products whose variants have different prices. */
  from?: boolean
  size?: 'sm' | 'lg'
}>(), { size: 'sm' })

const discountPercent = computed(() => props.compareAtPrice
  ? Math.round((1 - props.price / props.compareAtPrice) * 100)
  : 0)
</script>

<template>
  <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
    <span :class="size === 'lg' ? 'text-2xl font-bold' : 'font-bold'">
      <span v-if="from" class="text-xs font-normal text-muted">از </span>{{ formatPrice(price) }}
    </span>
    <template v-if="compareAtPrice">
      <del class="text-sm text-muted" :aria-label="`قیمت قبلی ${formatPrice(compareAtPrice)}`">{{ formatNumber(rialToToman(compareAtPrice)) }}</del>
      <UiBadge tone="danger">{{ formatNumber(discountPercent) }}٪ تخفیف</UiBadge>
    </template>
  </div>
</template>
