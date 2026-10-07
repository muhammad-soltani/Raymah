<script lang="ts" setup>
const props = withDefaults(defineProps<{
  subtotal: number
  shipping: number
  total: number
  freeOver?: number | null
  discount?: number
  discountCode?: string | null
}>(), { freeOver: null, discount: 0, discountCode: null })
// Free shipping is judged on the item total after the discount.
const remainingForFree = computed(() => (props.freeOver && props.shipping > 0 ? props.freeOver - (props.subtotal - props.discount) : 0))
</script>

<template>
  <dl class="flex flex-col gap-2 text-sm">
    <div class="flex justify-between"><dt class="text-muted">جمع کالاها</dt><dd>{{ formatPrice(subtotal) }}</dd></div>
    <div v-if="discount > 0" class="flex justify-between text-success">
      <dt>تخفیف<template v-if="discountCode"> (<bdi dir="ltr">{{ discountCode }}</bdi>)</template></dt>
      <dd>−{{ formatPrice(discount) }}</dd>
    </div>
    <div class="flex justify-between">
      <dt class="text-muted">هزینه ارسال</dt>
      <dd :class="shipping === 0 && subtotal > 0 ? 'text-success' : ''">{{ shipping === 0 && subtotal > 0 ? 'رایگان' : formatPrice(shipping) }}</dd>
    </div>
    <p v-if="remainingForFree > 0" class="rounded-md bg-accent/60 px-3 py-2 text-xs text-accent-fg">
      با {{ formatPrice(remainingForFree) }} خرید بیشتر، ارسال رایگان می‌شود.
    </p>
    <div class="mt-1 flex justify-between border-t border-border pt-3 text-base font-bold"><dt>مبلغ قابل پرداخت</dt><dd>{{ formatPrice(total) }}</dd></div>
  </dl>
</template>
