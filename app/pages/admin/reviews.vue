<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { AdminReview, ReviewStatus } from '#shared/types/content'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'نظرات', robots: 'noindex' })

const toast = useToast()
const status = ref<ReviewStatus | ''>('pending')
const page = ref(1)
watch(status, () => (page.value = 1))

const { data, status: loadStatus, refresh } = await useFetch<ApiSuccess<AdminReview[], PaginationMeta>>('/api/v1/admin/reviews', {
  query: computed(() => ({ status: status.value || undefined, page: page.value })),
})
const badges = useAdminBadges()

const tabs: { value: ReviewStatus | '', label: string }[] = [
  { value: 'pending', label: 'در انتظار بررسی' },
  { value: 'approved', label: 'تأییدشده' },
  { value: 'rejected', label: 'ردشده' },
  { value: '', label: 'همه' },
]

const busy = ref<string | null>(null)
async function moderate(review: AdminReview, next: 'approved' | 'rejected') {
  busy.value = review.id
  try {
    await $fetch(`/api/v1/admin/reviews/${review.id}/status`, { method: 'POST', body: { status: next } })
    toast.success(next === 'approved' ? 'نظر منتشر شد.' : 'نظر رد شد.')
    await Promise.all([refresh(), badges.refresh()])
  } catch (error) {
    toast.error(parseApiError(error).message)
  } finally {
    busy.value = null
  }
}

async function remove(review: AdminReview) {
  if (!confirm('این نظر برای همیشه حذف شود؟')) return
  try {
    await $fetch(`/api/v1/admin/reviews/${review.id}`, { method: 'DELETE' })
    toast.success('نظر حذف شد.')
    await Promise.all([refresh(), badges.refresh()])
  } catch (error) {
    toast.error(parseApiError(error).message)
  }
}

const statusTone = { pending: 'warning', approved: 'success', rejected: 'danger' } as const
const statusLabel = { pending: 'در انتظار', approved: 'تأییدشده', rejected: 'ردشده' } as const
</script>

<template>
  <div>
    <AdminPageHeader title="نظرات" description="نظرها فقط پس از تأیید در صفحه محصول نمایش داده می‌شوند." />

    <div role="tablist" class="mb-6 flex flex-wrap gap-2">
      <button
        v-for="t in tabs"
        :key="t.value"
        type="button"
        role="tab"
        :aria-selected="status === t.value"
        class="rounded-full border px-4 py-1.5 text-sm"
        :class="status === t.value ? 'border-primary bg-accent text-accent-fg' : 'border-border text-muted hover:text-text'"
        @click="status = t.value"
      >
        {{ t.label }}
      </button>
    </div>

    <UiErrorState v-if="loadStatus === 'error'" @retry="refresh()" />
    <UiCard v-else-if="data && !data.data.length">
      <UiEmptyState icon="heart" :title="status === 'pending' ? 'نظری در انتظار بررسی نیست' : 'نظری پیدا نشد'" />
    </UiCard>
    <ul v-else-if="data" class="flex flex-col gap-3">
      <li v-for="r in data.data" :key="r.id">
        <UiCard class="flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <UiStarRating :value="r.rating" :size="16" />
            <NuxtLink :to="`/products/${r.productSlug}`" target="_blank" class="font-medium hover:text-primary">{{ r.productName }}</NuxtLink>
            <UiBadge :tone="statusTone[r.status]">{{ statusLabel[r.status] }}</UiBadge>
            <UiBadge v-if="r.isVerifiedPurchase" tone="success">خریدار</UiBadge>
          </div>
          <p class="whitespace-pre-line text-sm leading-7">{{ r.text }}</p>
          <p class="text-xs text-muted">
            {{ r.authorName }}<template v-if="r.userPhone"> · <span dir="ltr">{{ r.userPhone }}</span></template> · {{ formatDate(r.createdAt) }}
          </p>
          <div class="flex flex-wrap gap-2">
            <UiButton v-if="r.status !== 'approved'" size="sm" :loading="busy === r.id" @click="moderate(r, 'approved')">تأیید و انتشار</UiButton>
            <UiButton v-if="r.status !== 'rejected'" size="sm" variant="secondary" :disabled="busy === r.id" @click="moderate(r, 'rejected')">رد کردن</UiButton>
            <UiButton size="sm" variant="ghost" class="text-danger" @click="remove(r)">حذف</UiButton>
          </div>
        </UiCard>
      </li>
    </ul>
    <UiPagination v-if="data?.meta" class="mt-6" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="p => (page = p)" />
  </div>
</template>
