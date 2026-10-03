<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'

/** Development-only stand-in for a bank payment page (PAYMENT_PROVIDER=fake). */
definePageMeta({ layout: false })
useSeoMeta({ title: 'درگاه پرداخت آزمایشی', robots: 'noindex, nofollow' })

const route = useRoute()
const authority = String(route.query.authority ?? '')
const amount = Number(route.query.amount ?? 0)
const busy = ref(false)
const error = ref('')

async function finish(success: boolean) {
  busy.value = true
  error.value = ''
  try {
    const res = await $fetch<ApiSuccess<{ callbackUrl: string }>>('/api/v1/payments/fake/complete', { method: 'POST', body: { authority, success } })
    window.location.href = res.data.callbackUrl
  } catch (e) {
    error.value = parseApiError(e).message
    busy.value = false
  }
}
</script>

<template>
  <div class="grid min-h-dvh place-items-center bg-surface-muted p-4">
    <div class="w-full max-w-sm rounded-xl border border-border bg-surface p-6 text-center shadow-pop">
      <UiBadge tone="warning">محیط آزمایشی — پولی جابه‌جا نمی‌شود</UiBadge>
      <h1 class="mt-4 text-xl">درگاه پرداخت آزمایشی</h1>
      <p class="mt-2 text-sm text-muted">مبلغ قابل پرداخت</p>
      <p class="mt-1 text-2xl font-bold">{{ formatPrice(amount) }}</p>
      <p class="mt-3 truncate text-xs text-muted" dir="ltr">{{ authority }}</p>
      <UiAlert v-if="error" tone="danger" class="mt-4 text-start">{{ error }}</UiAlert>
      <div class="mt-6 flex flex-col gap-2">
        <UiButton size="lg" block :loading="busy" @click="finish(true)">پرداخت موفق</UiButton>
        <UiButton variant="secondary" block :disabled="busy" @click="finish(false)">انصراف از پرداخت</UiButton>
      </div>
    </div>
  </div>
</template>
