<script lang="ts" setup>
import type { OrderItemData } from '#shared/types/commerce'

defineProps<{ items: OrderItemData[], linkProducts?: boolean }>()
</script>

<template>
  <ul class="divide-y divide-border">
    <li v-for="item in items" :key="item.id" class="flex items-center gap-3 py-3 text-sm">
      <div class="size-14 shrink-0 overflow-hidden rounded-md bg-surface-muted">
        <img v-if="item.imageUrl" :src="item.imageUrl" alt="" width="56" height="56" loading="lazy" class="size-full object-cover">
      </div>
      <div class="min-w-0 flex-1">
        <NuxtLink v-if="linkProducts && item.productId && item.productSlug" :to="`/products/${item.productSlug}`" class="font-medium hover:text-primary">{{ item.productName }}</NuxtLink>
        <p v-else class="font-medium">{{ item.productName }}</p>
        <p class="text-xs text-muted">
          {{ [item.variantLabel, item.sku ? `SKU: ${item.sku}` : null].filter(Boolean).join(' · ') }}
        </p>
        <p class="text-xs text-muted">{{ formatNumber(item.quantity) }} × {{ formatPrice(item.unitPrice) }}</p>
      </div>
      <p class="shrink-0 font-medium">{{ formatPrice(item.lineTotal) }}</p>
    </li>
  </ul>
</template>
