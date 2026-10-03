<script lang="ts" setup>
import type { CartLine } from '#shared/types/commerce'

const props = defineProps<{ line: CartLine, busy?: boolean }>()
const emit = defineEmits<{ quantity: [value: number], remove: [] }>()

const blocked = computed(() => props.line.issues.includes('unavailable') || props.line.issues.includes('out_of_stock'))
</script>

<template>
  <div class="flex gap-3 py-4 md:gap-4" :class="blocked && 'opacity-80'">
    <NuxtLink :to="line.productSlug ? `/products/${line.productSlug}` : undefined" class="size-20 shrink-0 overflow-hidden rounded-md bg-surface-muted md:size-24" tabindex="-1" aria-hidden="true">
      <CatalogMediaImage v-if="line.image" :media="line.image" size="thumb" sizes="96px" alt="" class="size-full object-cover" />
    </NuxtLink>

    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <NuxtLink v-if="line.productSlug" :to="`/products/${line.productSlug}`" class="font-medium hover:text-primary">{{ line.productName }}</NuxtLink>
          <p v-else class="font-medium">{{ line.productName }}</p>
          <p v-if="line.variantLabel" class="text-xs text-muted">{{ line.variantLabel }}</p>
        </div>
        <button type="button" class="shrink-0 rounded-md p-1 text-muted hover:text-danger" :aria-label="`حذف ${line.productName} از سبد`" :disabled="busy" @click="emit('remove')">
          <UiIcon name="close" :size="18" />
        </button>
      </div>

      <p v-if="line.issues.includes('unavailable')" class="text-xs text-danger">این کالا دیگر فروخته نمی‌شود. لطفاً آن را حذف کنید.</p>
      <p v-else-if="line.issues.includes('out_of_stock')" class="text-xs text-danger">این کالا ناموجود شده است. لطفاً آن را حذف کنید.</p>
      <p v-if="line.issues.includes('quantity_reduced')" class="text-xs text-warning">تعداد به {{ formatNumber(line.quantity) }} عدد (موجودی فعلی) کاهش یافت.</p>
      <p v-if="line.issues.includes('price_changed')" class="text-xs text-info">قیمت این کالا تغییر کرده است.</p>

      <div v-if="!blocked" class="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
        <div class="flex h-9 items-center rounded-md border border-border" role="group" :aria-label="`تعداد ${line.productName}`">
          <button type="button" class="grid size-9 place-items-center disabled:opacity-40" :disabled="busy || line.quantity >= line.maxQuantity" aria-label="افزایش" @click="emit('quantity', line.quantity + 1)">+</button>
          <span class="w-8 text-center text-sm">{{ formatNumber(line.quantity) }}</span>
          <button type="button" class="grid size-9 place-items-center disabled:opacity-40" :disabled="busy || line.quantity <= 1" aria-label="کاهش" @click="emit('quantity', line.quantity - 1)">−</button>
        </div>
        <div class="text-end">
          <p class="font-bold">{{ formatPrice(line.lineTotal) }}</p>
          <p v-if="line.quantity > 1" class="text-xs text-muted">هر عدد {{ formatPrice(line.unitPrice) }}</p>
        </div>
      </div>
    </div>
  </div>
</template>
