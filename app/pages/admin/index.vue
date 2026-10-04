<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { DashboardData } from '#shared/types/admin'
import { ORDER_STATUS_LABELS } from '#shared/utils/order-status'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'پیشخوان', robots: 'noindex' })

const { displayName } = useAuth()
const { data, status, refresh } = await useFetch<ApiSuccess<DashboardData>>('/api/v1/admin/dashboard')
const d = computed(() => data.value?.data ?? null)

const revenuePoints = computed(() => (d.value?.last30 ?? []).map(p => ({ key: p.date, label: formatDayMonth(p.date), value: p.revenue })))
const last30Revenue = computed(() => (d.value?.last30 ?? []).reduce((s, p) => s + p.revenue, 0))
const statusItems = computed(() => (d.value?.statusCounts ?? []).map(s => ({
  key: s.status, label: ORDER_STATUS_LABELS[s.status], value: s.count, to: `/admin/orders?status=${s.status}`,
})))
const toProcess = computed(() => d.value?.statusCounts?.find(s => s.status === 'paid')?.count ?? 0)
</script>

<template>
  <div class="flex flex-col gap-6">
    <div>
      <h1 class="text-2xl">پیشخوان</h1>
      <p class="mt-1 text-sm text-muted">{{ displayName }}، خوش آمدید. {{ formatDate(new Date()) }}</p>
    </div>

    <UiLoadingState v-if="status === 'pending' && !d" />
    <UiErrorState v-else-if="status === 'error' || !d" @retry="refresh()" />
    <template v-else>
      <!-- Things waiting for the admin -->
      <div v-if="toProcess || d.pendingReviews || d.newMessages || d.lowStock?.length" class="flex flex-wrap gap-2">
        <UiButton v-if="toProcess" size="sm" variant="secondary" to="/admin/orders?status=paid">{{ formatNumber(toProcess) }} سفارش آماده پردازش</UiButton>
        <UiButton v-if="d.pendingReviews" size="sm" variant="secondary" to="/admin/reviews">{{ formatNumber(d.pendingReviews) }} نظر در انتظار تأیید</UiButton>
        <UiButton v-if="d.newMessages" size="sm" variant="secondary" to="/admin/messages">{{ formatNumber(d.newMessages) }} پیام جدید</UiButton>
        <UiButton v-if="d.lowStock?.length" size="sm" variant="secondary" to="#low-stock">{{ formatNumber(d.lowStock.length) }} کالای رو به اتمام</UiButton>
      </div>

      <div class="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <ChartStatTile v-if="d.today" label="فروش امروز" :value="formatTomanCompact(d.today.revenue)" :sub="`${formatNumber(d.today.orders)} سفارش پرداخت‌شده · تومان`" to="/admin/reports" />
        <ChartStatTile v-if="d.last30" label="فروش ۳۰ روز اخیر" :value="formatTomanCompact(last30Revenue)" sub="تومان" to="/admin/reports" />
        <ChartStatTile v-if="d.totals.orders !== null" label="کل سفارش‌ها" :value="formatNumber(d.totals.orders)" to="/admin/orders" />
        <ChartStatTile label="کاربران" :value="formatNumber(d.totals.users)" :sub="`${formatNumber(d.totals.products)} محصول منتشرشده`" />
      </div>

      <div class="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <UiCard v-if="d.last30">
          <ChartColumnChart title="فروش روزانه — ۳۰ روز اخیر (تومان)" :points="revenuePoints" :format="formatTomanCompact" />
        </UiCard>
        <UiCard v-if="d.statusCounts">
          <h2 class="mb-4 text-sm font-medium">سفارش‌ها بر اساس وضعیت</h2>
          <ChartBarList :items="statusItems" empty-text="هنوز سفارشی ثبت نشده است." />
        </UiCard>
      </div>

      <div class="grid gap-6 xl:grid-cols-2">
        <UiCard v-if="d.recentOrders">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="text-sm font-medium">آخرین سفارش‌ها</h2>
            <NuxtLink to="/admin/orders" class="text-xs text-primary hover:underline">همه</NuxtLink>
          </div>
          <p v-if="!d.recentOrders.length" class="py-6 text-center text-sm text-muted">هنوز سفارشی ثبت نشده است.</p>
          <ul v-else class="divide-y divide-border">
            <li v-for="o in d.recentOrders" :key="o.id">
              <NuxtLink :to="`/admin/orders/${o.id}`" class="flex items-center gap-3 py-2.5 text-sm hover:text-primary">
                <span class="font-medium">#{{ formatNumber(o.number) }}</span>
                <span class="min-w-0 flex-1 truncate text-muted">{{ o.customerName }}</span>
                <UiBadge v-if="o.awaitingReview" tone="warning">واریز</UiBadge>
                <CommerceOrderStatusBadge :status="o.status" />
                <span class="w-28 shrink-0 text-end tabular-nums">{{ formatPrice(o.total) }}</span>
              </NuxtLink>
            </li>
          </ul>
        </UiCard>

        <UiCard v-if="d.lowStock" id="low-stock">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="text-sm font-medium">موجودی رو به اتمام</h2>
            <NuxtLink to="/admin/products" class="text-xs text-primary hover:underline">محصولات</NuxtLink>
          </div>
          <p v-if="!d.lowStock.length" class="py-6 text-center text-sm text-muted">موجودی همه کالاها کافی است.</p>
          <ul v-else class="divide-y divide-border">
            <li v-for="item in d.lowStock" :key="item.variantId">
              <NuxtLink :to="`/admin/products/${item.productId}`" class="flex items-center gap-3 py-2.5 text-sm hover:text-primary">
                <span class="min-w-0 flex-1 truncate">{{ item.productName }}<span v-if="item.variantLabel" class="text-muted"> — {{ item.variantLabel }}</span></span>
                <UiBadge :tone="item.stock === 0 ? 'danger' : 'warning'">{{ item.stock === 0 ? 'ناموجود' : `${formatNumber(item.stock)} عدد` }}</UiBadge>
              </NuxtLink>
            </li>
          </ul>
        </UiCard>

        <UiCard v-if="d.recentUsers">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="text-sm font-medium">کاربران جدید</h2>
            <NuxtLink to="/admin/users" class="text-xs text-primary hover:underline">همه</NuxtLink>
          </div>
          <ul class="divide-y divide-border">
            <li v-for="u in d.recentUsers" :key="u.id">
              <NuxtLink :to="`/admin/users/${u.id}`" class="flex items-center gap-3 py-2.5 text-sm hover:text-primary">
                <span class="min-w-0 flex-1 truncate">{{ u.name }}</span>
                <span dir="ltr" class="text-muted">{{ u.phone }}</span>
                <span class="w-24 shrink-0 text-end text-xs text-muted">{{ formatDate(u.createdAt) }}</span>
              </NuxtLink>
            </li>
          </ul>
        </UiCard>
      </div>
    </template>
  </div>
</template>
