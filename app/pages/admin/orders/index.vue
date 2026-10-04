<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { AdminOrderRow } from '#shared/types/commerce'
import { ORDER_STATUS_LABELS, ORDER_STATUSES } from '#shared/utils/order-status'
import { PAYMENT_METHOD_LABELS } from '#shared/utils/payment-methods'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'سفارش‌ها', robots: 'noindex' })

const route = useRoute()
const page = ref(1)
const q = ref('')
// "review" is not an order status: it lists orders whose card-to-card transfer awaits confirmation.
const status = ref(route.query.awaitingReview ? 'review' : typeof route.query.status === 'string' ? route.query.status : '')
watch([q, status], () => (page.value = 1))

const { data, status: loadStatus, refresh } = await useFetch<ApiSuccess<AdminOrderRow[], PaginationMeta>>('/api/v1/admin/orders', {
  query: computed(() => ({
    page: page.value,
    q: q.value || undefined,
    status: status.value && status.value !== 'review' ? status.value : undefined,
    awaitingReview: status.value === 'review' ? '1' : undefined,
  })),
})

const statusOptions = [
  { value: '', label: 'همه وضعیت‌ها' },
  { value: 'review', label: 'واریز کارت به کارت در انتظار تأیید' },
  ...ORDER_STATUSES.map(s => ({ value: s, label: ORDER_STATUS_LABELS[s] })),
]
const columns = [
  { key: 'number', label: 'سفارش' },
  { key: 'customer', label: 'مشتری' },
  { key: 'status', label: 'وضعیت' },
  { key: 'total', label: 'مبلغ' },
  { key: 'createdAt', label: 'تاریخ' },
]
</script>

<template>
  <div>
    <AdminPageHeader title="سفارش‌ها" :description="data?.meta ? `${formatNumber(data.meta.total)} سفارش` : undefined" />

    <div class="mb-4 grid gap-3 sm:grid-cols-[1fr_14rem]">
      <UiInput v-model.lazy="q" type="search" placeholder="شماره سفارش، نام یا موبایل مشتری…" aria-label="جستجوی سفارش" />
      <UiSelect v-model="status" :options="statusOptions" aria-label="فیلتر وضعیت" />
    </div>

    <UiErrorState v-if="loadStatus === 'error'" @retry="refresh()" />
    <UiCard v-else-if="data && !data.data.length">
      <UiEmptyState icon="cart" title="سفارشی پیدا نشد" :description="q || status ? 'فیلترها را تغییر دهید.' : 'هنوز سفارشی ثبت نشده است.'" />
    </UiCard>
    <UiDataTable v-else-if="data" :columns="columns" :rows="data.data" caption="فهرست سفارش‌ها">
      <template #cell-number="{ row }">
        <NuxtLink :to="`/admin/orders/${row.id}`" class="font-medium hover:text-primary">#{{ formatNumber(row.number) }}</NuxtLink>
        <p class="text-xs text-muted">{{ formatNumber(row.itemCount) }} کالا<template v-if="row.paymentMethod"> · {{ PAYMENT_METHOD_LABELS[row.paymentMethod] }}</template></p>
      </template>
      <template #cell-customer="{ row }">
        <p>{{ row.customerName }}</p>
        <p class="text-xs text-muted" dir="ltr">{{ row.customerPhone }}</p>
      </template>
      <template #cell-status="{ row }">
        <div class="flex flex-col items-start gap-1">
          <CommerceOrderStatusBadge :status="row.status" />
          <UiBadge v-if="row.awaitingReview" tone="warning">واریز در انتظار تأیید</UiBadge>
          <UiBadge v-if="row.paymentStatus === 'refund_required'" tone="danger">نیاز به بازگشت وجه</UiBadge>
        </div>
      </template>
      <template #cell-total="{ row }">{{ formatPrice(row.total) }}</template>
      <template #cell-createdAt="{ row }"><span class="text-muted">{{ formatDate(row.createdAt) }}</span></template>
    </UiDataTable>

    <UiPagination v-if="data?.meta" class="mt-6" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="p => (page = p)" />
  </div>
</template>
