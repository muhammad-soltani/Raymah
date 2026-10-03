<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { MyReview } from '#shared/types/content'

definePageMeta({ layout: 'account', middleware: 'auth' })
useSeoMeta({ title: 'نظرات من', robots: 'noindex' })

const toast = useToast()
const { data, status, refresh } = await useFetch<ApiSuccess<MyReview[]>>('/api/v1/users/me/reviews')

const statusInfo = {
  pending: { label: 'در انتظار بررسی', tone: 'warning' },
  approved: { label: 'منتشر شده', tone: 'success' },
  rejected: { label: 'تأیید نشد', tone: 'danger' },
} as const

async function remove(review: MyReview) {
  if (!confirm('این نظر حذف شود؟')) return
  try {
    await $fetch(`/api/v1/users/me/reviews/${review.id}`, { method: 'DELETE' })
    toast.success('نظر حذف شد.')
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  }
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <h1 class="text-xl">نظرات من</h1>
    <UiErrorState v-if="status === 'error'" @retry="refresh()" />
    <UiCard v-else-if="data && !data.data.length">
      <UiEmptyState icon="heart" title="هنوز نظری ثبت نکرده‌اید" description="از صفحه هر محصول می‌توانید درباره آن نظر بدهید." />
    </UiCard>
    <ul v-else-if="data" class="flex flex-col gap-3">
      <li v-for="r in data.data" :key="r.id">
        <UiCard class="flex flex-col gap-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <NuxtLink :to="`/products/${r.productSlug}`" class="font-medium hover:text-primary">{{ r.productName }}</NuxtLink>
            <UiBadge :tone="statusInfo[r.status].tone">{{ statusInfo[r.status].label }}</UiBadge>
          </div>
          <UiStarRating :value="r.rating" :size="14" />
          <p class="whitespace-pre-line text-sm leading-7 text-muted">{{ r.text }}</p>
          <div class="flex gap-2">
            <UiButton size="sm" variant="secondary" :to="`/products/${r.productSlug}#reviews-title`">ویرایش</UiButton>
            <UiButton size="sm" variant="ghost" class="text-danger" @click="remove(r)">حذف</UiButton>
          </div>
        </UiCard>
      </li>
    </ul>
  </div>
</template>
