<script lang="ts" setup>
import { ORDER_STATUS_LABELS, ORDER_STATUS_TONES, type OrderStatus } from '#shared/utils/order-status'

defineProps<{ status: OrderStatus }>()
</script>

<template>
  <UiBadge :tone="ORDER_STATUS_TONES[status]">{{ ORDER_STATUS_LABELS[status] }}</UiBadge>
</template>
