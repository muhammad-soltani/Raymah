<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { SalesReport } from '#shared/types/admin'
import { addDaysIso, formatJalaliShort, isoToJalali, jalaliToIso, parseJalali, tehranToday } from '#shared/utils/jalali'
import { ORDER_STATUS_LABELS } from '#shared/utils/order-status'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'گزارش‌ها', robots: 'noindex' })

type Preset = 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'custom'
const route = useRoute()
const router = useRouter()

const today = tehranToday()
function presetRange(p: Exclude<Preset, 'custom'>): [string, string] {
  switch (p) {
    case 'today': return [today, today]
    case 'yesterday': return [addDaysIso(today, -1), addDaysIso(today, -1)]
    case '7d': return [addDaysIso(today, -6), today]
    case '30d': return [addDaysIso(today, -29), today]
    case 'month': {
      const j = isoToJalali(today)
      return [jalaliToIso({ ...j, jd: 1 }), today]
    }
  }
}
const presets: { value: Preset, label: string }[] = [
  { value: 'today', label: 'امروز' },
  { value: 'yesterday', label: 'دیروز' },
  { value: '7d', label: '۷ روز اخیر' },
  { value: '30d', label: '۳۰ روز اخیر' },
  { value: 'month', label: 'این ماه' },
  { value: 'custom', label: 'بازه دلخواه' },
]

// The range lives in the URL so reports can be bookmarked and shared.
const preset = computed<Preset>(() => presets.find(p => p.value === route.query.preset)?.value ?? '30d')
const range = computed<[string, string]>(() => {
  if (preset.value === 'custom' && typeof route.query.from === 'string' && typeof route.query.to === 'string') return [route.query.from, route.query.to]
  return presetRange(preset.value === 'custom' ? '30d' : preset.value)
})

const { data, status, error, refresh } = await useFetch<ApiSuccess<SalesReport>>('/api/v1/admin/reports/sales', {
  query: computed(() => ({ from: range.value[0], to: range.value[1] })),
})
const report = computed(() => data.value?.data ?? null)

function choose(p: Preset) {
  if (p === 'custom') {
    customFrom.value = formatJalaliShort(isoToJalali(range.value[0]))
    customTo.value = formatJalaliShort(isoToJalali(range.value[1]))
    customOpen.value = true
    return
  }
  customOpen.value = false
  router.replace({ query: { preset: p } })
}

const customOpen = ref(preset.value === 'custom')
const customFrom = ref(formatJalaliShort(isoToJalali(range.value[0])))
const customTo = ref(formatJalaliShort(isoToJalali(range.value[1])))
const customError = ref('')
function applyCustom() {
  const from = parseJalali(customFrom.value)
  const to = parseJalali(customTo.value)
  if (!from || !to) {
    customError.value = 'تاریخ را به شکل ۱۴۰۵/۰۷/۰۱ وارد کنید.'
    return
  }
  const [f, t] = [jalaliToIso(from), jalaliToIso(to)]
  if (f > t) {
    customError.value = 'تاریخ شروع باید قبل از تاریخ پایان باشد.'
    return
  }
  customError.value = ''
  router.replace({ query: { preset: 'custom', from: f, to: t } })
}

const rangeLabel = computed(() => {
  const [f, t] = range.value
  return f === t ? formatDate(`${f}T12:00:00Z`) : `${formatDate(`${f}T12:00:00Z`)} تا ${formatDate(`${t}T12:00:00Z`)}`
})

const revenuePoints = computed(() => (report.value?.daily ?? []).map(p => ({ key: p.date, label: formatDayMonth(p.date), value: p.revenue })))
const orderPoints = computed(() => (report.value?.daily ?? []).map(p => ({ key: p.date, label: formatDayMonth(p.date), value: p.orders })))
const bestItems = computed(() => (report.value?.bestSellers ?? []).map(b => ({
  key: b.productId ?? b.name, label: `${b.name} (${formatNumber(b.quantity)} عدد)`, value: b.revenue, to: b.productId ? `/admin/products/${b.productId}` : undefined,
})))
const statusItems = computed(() => (report.value?.statusBreakdown ?? []).map(s => ({ key: s.status, label: ORDER_STATUS_LABELS[s.status], value: s.count })))

/** CSV of the daily series (UTF-8 with BOM so Excel shows Persian correctly). */
function exportCsv() {
  if (!report.value) return
  const rows = [
    ['تاریخ', 'تاریخ میلادی', 'فروش (تومان)', 'سفارش پرداخت‌شده'],
    ...report.value.daily.map(p => [formatJalaliShort(isoToJalali(p.date)), p.date, String(rialToToman(p.revenue)), String(p.orders)]),
  ]
  const csv = `﻿${rows.map(r => r.map(c => `"${c.replace(/"/g, '""')}"`).join(',')).join('\r\n')}`
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: `report-${range.value[0]}-${range.value[1]}.csv` })
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <AdminPageHeader title="گزارش‌ها" :description="rangeLabel">
      <UiButton variant="secondary" size="sm" :disabled="!report" @click="exportCsv">خروجی CSV</UiButton>
    </AdminPageHeader>

    <!-- Filters: one row above the charts -->
    <div class="flex flex-col gap-3">
      <div role="radiogroup" aria-label="بازه گزارش" class="flex flex-wrap gap-2">
        <button
          v-for="p in presets"
          :key="p.value"
          type="button"
          role="radio"
          :aria-checked="(customOpen ? 'custom' : preset) === p.value"
          class="rounded-full border px-4 py-1.5 text-sm"
          :class="(customOpen ? 'custom' : preset) === p.value ? 'border-primary bg-accent text-accent-fg' : 'border-border text-muted hover:text-text'"
          @click="choose(p.value)"
        >
          {{ p.label }}
        </button>
      </div>
      <form v-if="customOpen" class="flex flex-wrap items-end gap-3" @submit.prevent="applyCustom">
        <div class="w-36"><UiInput v-model="customFrom" label="از تاریخ" placeholder="۱۴۰۵/۰۷/۰۱" ltr /></div>
        <div class="w-36"><UiInput v-model="customTo" label="تا تاریخ" placeholder="۱۴۰۵/۰۷/۳۰" ltr /></div>
        <UiButton type="submit">نمایش</UiButton>
        <p v-if="customError" class="w-full text-xs text-danger">{{ customError }}</p>
      </form>
    </div>

    <UiAlert v-if="error" tone="danger">{{ parseApiError(error).message }}</UiAlert>
    <UiLoadingState v-else-if="status === 'pending' && !report" />
    <template v-else-if="report">
      <div class="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4" :class="status === 'pending' && 'opacity-60'">
        <ChartStatTile label="فروش" :value="formatTomanCompact(report.summary.revenue)" :sub="`${formatPrice(report.summary.revenue)}`" />
        <ChartStatTile label="سفارش پرداخت‌شده" :value="formatNumber(report.summary.paidOrders)" :sub="`${formatNumber(report.summary.itemsSold)} کالا فروخته شد`" />
        <ChartStatTile label="میانگین هر سفارش" :value="formatTomanCompact(report.summary.averageOrderValue)" sub="تومان" />
        <ChartStatTile label="کاربران جدید" :value="formatNumber(report.summary.newUsers)" />
      </div>

      <div class="grid gap-6 xl:grid-cols-2">
        <UiCard><ChartColumnChart title="فروش روزانه (تومان)" :points="revenuePoints" :format="formatTomanCompact" /></UiCard>
        <UiCard><ChartColumnChart title="تعداد سفارش پرداخت‌شده در روز" :points="orderPoints" :format="formatNumber" /></UiCard>
      </div>

      <div class="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <UiCard>
          <h2 class="mb-4 text-sm font-medium">پرفروش‌ترین محصولات (بر اساس تعداد)</h2>
          <ChartBarList :items="bestItems" :format="formatTomanCompact" empty-text="در این بازه فروشی ثبت نشده است." />
        </UiCard>
        <UiCard>
          <h2 class="mb-1 text-sm font-medium">سفارش‌های ثبت‌شده در این بازه</h2>
          <p class="mb-4 text-xs text-muted">
            {{ formatNumber(report.summary.ordersCreated) }} سفارش · {{ formatNumber(report.summary.completed) }} تحویل‌شده · {{ formatNumber(report.summary.cancelled) }} لغوشده · {{ formatNumber(report.summary.failed) }} ناموفق
          </p>
          <ChartBarList :items="statusItems" empty-text="سفارشی ثبت نشده است." />
        </UiCard>
      </div>
      <p class="text-xs text-muted">فروش فقط شامل سفارش‌های با پرداخت تأییدشده است (بدون موارد نیازمند بازگشت وجه) و بر اساس روز تقویمی تهران محاسبه می‌شود.</p>
    </template>
  </div>
</template>
