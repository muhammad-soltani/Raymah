<script lang="ts" setup>
import { ORDER_PROGRESS, ORDER_STATUS_LABELS, type OrderStatus } from '#shared/utils/order-status'

const props = defineProps<{ status: OrderStatus }>()
const current = computed(() => ORDER_PROGRESS.indexOf(props.status))
</script>

<template>
  <ol v-if="current >= 0" class="grid grid-cols-5 gap-1" aria-label="مراحل سفارش">
    <li v-for="(step, i) in ORDER_PROGRESS" :key="step" class="flex flex-col items-center gap-2 text-center" :aria-current="i === current ? 'step' : undefined">
      <span class="h-1.5 w-full rounded-full" :class="i <= current ? 'bg-primary' : 'bg-surface-muted'" />
      <span class="text-[11px] leading-4 md:text-xs" :class="i <= current ? 'font-medium text-text' : 'text-muted'">{{ ORDER_STATUS_LABELS[step] }}</span>
    </li>
  </ol>
</template>
