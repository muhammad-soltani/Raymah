<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { OrderSummary } from '#shared/types/commerce'

definePageMeta({ layout: 'account', middleware: 'auth' })
useSeoMeta({ title: 'سفارش‌های من', robots: 'noindex' })

const page = ref(1)
const { data, status, refresh } = await useFetch<ApiSuccess<OrderSummary[], PaginationMeta>>('/api/v1/orders', {
  query: computed(() => ({ page: page.value })),
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <h1 class="text-xl">سفارش‌های من</h1>

    <UiErrorState v-if="status === 'error'" @retry="refresh()" />
    <UiCard v-else-if="data && !data.data.length">
      <UiEmptyState icon="box" title="هنوز سفارشی ثبت نکرده‌اید" description="پس از خرید، وضعیت سفارش‌هایتان را اینجا می‌بینید.">
        <UiButton to="/products">مشاهده محصولات</UiButton>
      </UiEmptyState>
    </UiCard>
    <ul v-else-if="data" class="flex flex-col gap-3">
      <li v-for="o in data.data" :key="o.id">
        <NuxtLink :to="`/account/orders/${o.id}`" class="flex items-center gap-4 rounded-lg border border-border bg-surface p-4 transition-colors hover:border-primary/40">
          <div class="size-14 shrink-0 overflow-hidden rounded-md bg-surface-muted">
            <img v-if="o.firstImageUrl" :src="o.firstImageUrl" alt="" width="56" height="56" loading="lazy" class="size-full object-cover">
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <p class="font-medium">سفارش {{ formatNumber(o.number) }}</p>
              <CommerceOrderStatusBadge :status="o.status" />
              <UiBadge v-if="o.awaitingReview" tone="info">در انتظار تأیید واریز</UiBadge>
            </div>
            <p class="mt-1 text-xs text-muted">{{ formatDate(o.createdAt) }} · {{ formatNumber(o.itemCount) }} کالا</p>
          </div>
          <p class="shrink-0 font-medium">{{ formatPrice(o.total) }}</p>
          <UiIcon name="chevronLeft" :size="18" class="shrink-0 text-muted" />
        </NuxtLink>
      </li>
    </ul>
    <UiPagination v-if="data?.meta" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="p => (page = p)" />
  </div>
</template>
