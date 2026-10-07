<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { AdminDiscountCode } from '#shared/types/admin'
import { describeDiscount } from '#shared/utils/discount'
import { addDaysIso, formatJalaliShort, isoToJalali, jalaliToIso, parseJalali, tehranToday } from '#shared/utils/jalali'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'کدهای تخفیف', robots: 'noindex' })

const toast = useToast()
const page = ref(1)
const q = ref('')
watch(q, () => (page.value = 1))
const { data, status, refresh } = await useFetch<ApiSuccess<AdminDiscountCode[], PaginationMeta>>('/api/v1/admin/discounts', {
  query: computed(() => ({ page: page.value, q: q.value || undefined })),
})

// Dates are typed as Jalali days in Tehran time (Iran has no daylight saving: +03:30).
const TEHRAN = '+03:30'
const dayStart = (text: string) => {
  const j = parseJalali(text)
  return j ? `${jalaliToIso(j)}T00:00:00${TEHRAN}` : undefined
}
/** End date is inclusive: the code works until the end of that day. */
const dayEnd = (text: string) => {
  const j = parseJalali(text)
  return j ? `${addDaysIso(jalaliToIso(j), 1)}T00:00:00${TEHRAN}` : undefined
}
const toJalaliText = (iso: string | null, end = false) =>
  iso ? formatJalaliShort(isoToJalali(tehranToday(new Date(new Date(iso).getTime() - (end ? 1 : 0))))) : ''

function statusOf(d: AdminDiscountCode): { label: string, tone: 'success' | 'neutral' | 'warning' | 'danger' } {
  const now = Date.now()
  if (!d.isActive) return { label: 'غیرفعال', tone: 'neutral' }
  if (d.endsAt && new Date(d.endsAt).getTime() <= now) return { label: 'منقضی', tone: 'danger' }
  if (d.usageLimit !== null && d.usedCount >= d.usageLimit) return { label: 'تمام‌شده', tone: 'danger' }
  if (d.startsAt && new Date(d.startsAt).getTime() > now) return { label: 'زمان‌بندی‌شده', tone: 'warning' }
  return { label: 'فعال', tone: 'success' }
}

// ---------- form ----------
const formOpen = ref(false)
const editing = ref<AdminDiscountCode | null>(null)
const form = reactive({
  code: '', description: '', type: 'percent' as 'percent' | 'fixed', value: '', maxDiscount: '', minSubtotal: '',
  startsAt: '', endsAt: '', usageLimit: '', perUserLimit: '1', isActive: true,
})
const fields = ref<Record<string, string>>({})
const saving = ref(false)
const toman = (rial: number | null) => (rial === null ? '' : String(rial / 10))

function openForm(d: AdminDiscountCode | null) {
  editing.value = d
  Object.assign(form, {
    code: d?.code ?? '',
    description: d?.description ?? '',
    type: d?.type ?? 'percent',
    value: d ? String(d.type === 'percent' ? d.value : d.value / 10) : '',
    maxDiscount: toman(d?.maxDiscount ?? null),
    minSubtotal: toman(d?.minSubtotal ?? null),
    startsAt: toJalaliText(d?.startsAt ?? null),
    endsAt: toJalaliText(d?.endsAt ?? null, true),
    usageLimit: d?.usageLimit ? String(d.usageLimit) : '',
    perUserLimit: d ? (d.perUserLimit ? String(d.perUserLimit) : '') : '1',
    isActive: d?.isActive ?? true,
  })
  fields.value = {}
  formOpen.value = true
}

const num = (v: string) => (v.trim() ? Number(toEnglishDigits(v).replace(/[,٬\s]/g, '')) : null)

async function save() {
  fields.value = {}
  const startsAt = form.startsAt.trim() ? dayStart(form.startsAt) : null
  const endsAt = form.endsAt.trim() ? dayEnd(form.endsAt) : null
  if (startsAt === undefined) fields.value.startsAt = 'تاریخ را به شکل ۱۴۰۵/۰۷/۱۵ وارد کنید.'
  if (endsAt === undefined) fields.value.endsAt = 'تاریخ را به شکل ۱۴۰۵/۰۷/۱۵ وارد کنید.'
  if (Object.keys(fields.value).length) return
  saving.value = true
  const body = {
    code: form.code,
    description: form.description,
    type: form.type,
    value: num(form.value) ?? 0,
    maxDiscountToman: form.type === 'percent' ? num(form.maxDiscount) : null,
    minSubtotalToman: num(form.minSubtotal),
    startsAt,
    endsAt,
    usageLimit: num(form.usageLimit),
    perUserLimit: num(form.perUserLimit),
    isActive: form.isActive,
  }
  try {
    if (editing.value) await $fetch(`/api/v1/admin/discounts/${editing.value.id}`, { method: 'PUT', body })
    else await $fetch('/api/v1/admin/discounts', { method: 'POST', body })
    toast.success('کد تخفیف ذخیره شد.')
    formOpen.value = false
    await refresh()
  } catch (error) {
    const parsed = parseApiError(error)
    fields.value = parsed.fields
    if (!Object.keys(parsed.fields).length) toast.error(parsed.message)
  } finally {
    saving.value = false
  }
}

async function toggle(d: AdminDiscountCode) {
  const body = {
    code: d.code, description: d.description, type: d.type,
    value: d.type === 'percent' ? d.value : d.value / 10,
    maxDiscountToman: d.maxDiscount === null ? null : d.maxDiscount / 10,
    minSubtotalToman: d.minSubtotal === null ? null : d.minSubtotal / 10,
    startsAt: d.startsAt, endsAt: d.endsAt, usageLimit: d.usageLimit, perUserLimit: d.perUserLimit, isActive: !d.isActive,
  }
  try {
    await $fetch(`/api/v1/admin/discounts/${d.id}`, { method: 'PUT', body })
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  }
}

async function remove(d: AdminDiscountCode) {
  if (!confirm(`کد «${d.code}» حذف شود؟`)) return
  try {
    await $fetch(`/api/v1/admin/discounts/${d.id}`, { method: 'DELETE' })
    toast.success('کد تخفیف حذف شد.')
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  }
}

const columns = [
  { key: 'code', label: 'کد' },
  { key: 'value', label: 'تخفیف' },
  { key: 'usage', label: 'استفاده' },
  { key: 'period', label: 'بازه' },
  { key: 'status', label: 'وضعیت' },
  { key: 'actions', label: '' },
]
const typeOptions = [{ value: 'percent', label: 'درصدی' }, { value: 'fixed', label: 'مبلغ ثابت (تومان)' }]
</script>

<template>
  <div>
    <AdminPageHeader title="کدهای تخفیف" description="مشتری کد را در صفحه تکمیل خرید وارد می‌کند. تخفیف فقط روی کالاها اعمال می‌شود، نه هزینه ارسال.">
      <UiButton @click="openForm(null)">کد جدید</UiButton>
    </AdminPageHeader>

    <div class="mb-4 sm:max-w-sm">
      <UiInput v-model.lazy="q" type="search" placeholder="جستجوی کد…" aria-label="جستجوی کد تخفیف" ltr />
    </div>

    <UiLoadingState v-if="status === 'pending' && !data" />
    <UiErrorState v-else-if="status === 'error'" @retry="refresh()" />
    <UiCard v-else-if="data && !data.data.length">
      <UiEmptyState icon="sparkle" :title="q ? 'کدی پیدا نشد' : 'هنوز کد تخفیفی نساخته‌اید'" :description="q ? 'عبارت دیگری جستجو کنید.' : 'با «کد جدید» اولین کد را بسازید.'" />
    </UiCard>
    <UiDataTable v-else-if="data" :columns="columns" :rows="data.data" caption="فهرست کدهای تخفیف">
      <template #cell-code="{ row }">
        <p dir="ltr" class="text-start font-medium">{{ row.code }}</p>
        <p v-if="row.description" class="text-xs text-muted">{{ row.description }}</p>
      </template>
      <template #cell-value="{ row }">
        <p>{{ describeDiscount(row) }}</p>
        <p v-if="row.minSubtotal" class="text-xs text-muted">خرید از {{ formatPrice(row.minSubtotal) }}</p>
      </template>
      <template #cell-usage="{ row }">
        <p>{{ formatNumber(row.usedCount) }}{{ row.usageLimit ? ` از ${formatNumber(row.usageLimit)}` : '' }}</p>
        <p class="text-xs text-muted">{{ row.perUserLimit ? `هر مشتری ${formatNumber(row.perUserLimit)} بار` : 'بدون محدودیت برای هر مشتری' }}</p>
        <p v-if="row.totalDiscount" class="text-xs text-muted">مجموع: {{ formatPrice(row.totalDiscount) }}</p>
      </template>
      <template #cell-period="{ row }">
        <span class="text-xs text-muted">
          {{ row.startsAt ? `از ${toJalaliText(row.startsAt)}` : 'از همین حالا' }}<br>
          {{ row.endsAt ? `تا ${toJalaliText(row.endsAt, true)}` : 'بدون پایان' }}
        </span>
      </template>
      <template #cell-status="{ row }">
        <UiBadge :tone="statusOf(row).tone">{{ statusOf(row).label }}</UiBadge>
      </template>
      <template #cell-actions="{ row }">
        <div class="flex flex-wrap justify-end gap-1">
          <UiButton size="sm" variant="ghost" @click="toggle(row)">{{ row.isActive ? 'غیرفعال' : 'فعال' }}</UiButton>
          <UiButton size="sm" variant="ghost" @click="openForm(row)">ویرایش</UiButton>
          <UiButton v-if="!row.usedCount" size="sm" variant="ghost" class="text-danger" @click="remove(row)">حذف</UiButton>
        </div>
      </template>
    </UiDataTable>

    <UiPagination v-if="data?.meta" class="mt-6" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="p => (page = p)" />

    <UiModal v-model:open="formOpen" :title="editing ? 'ویرایش کد تخفیف' : 'کد تخفیف جدید'">
      <form class="flex flex-col gap-4" novalidate @submit.prevent="save">
        <div class="grid gap-4 sm:grid-cols-2">
          <UiInput v-model="form.code" label="کد" ltr placeholder="RAYMAH20" hint="حروف انگلیسی، عدد، - یا _" :error="fields.code" />
          <UiInput v-model="form.description" label="توضیح (فقط برای مدیر)" :error="fields.description" />
          <UiSelect v-model="form.type" label="نوع تخفیف" :options="typeOptions" />
          <UiInput v-model="form.value" :label="form.type === 'percent' ? 'درصد تخفیف' : 'مبلغ تخفیف (تومان)'" inputmode="numeric" ltr :error="fields.value" />
          <UiInput v-if="form.type === 'percent'" v-model="form.maxDiscount" label="سقف تخفیف (تومان، اختیاری)" inputmode="numeric" ltr :error="fields.maxDiscountToman" />
          <UiInput v-model="form.minSubtotal" label="حداقل مبلغ خرید (تومان، اختیاری)" inputmode="numeric" ltr hint="جمع کالاها، بدون ارسال" :error="fields.minSubtotalToman" />
          <UiInput v-model="form.startsAt" label="تاریخ شروع (اختیاری)" placeholder="۱۴۰۵/۰۷/۱۵" ltr :error="fields.startsAt" />
          <UiInput v-model="form.endsAt" label="تاریخ پایان (اختیاری)" placeholder="۱۴۰۵/۰۸/۱۵" ltr hint="تا پایان همین روز معتبر است" :error="fields.endsAt" />
          <UiInput v-model="form.usageLimit" label="تعداد کل استفاده (اختیاری)" inputmode="numeric" ltr hint="خالی = نامحدود" :error="fields.usageLimit" />
          <UiInput v-model="form.perUserLimit" label="دفعات استفاده هر مشتری" inputmode="numeric" ltr hint="خالی = نامحدود" :error="fields.perUserLimit" />
        </div>
        <label class="flex items-center gap-2 text-sm"><input v-model="form.isActive" type="checkbox" class="size-4 accent-(--primary)"> فعال</label>
        <div class="flex justify-end gap-2">
          <UiButton variant="secondary" @click="formOpen = false">انصراف</UiButton>
          <UiButton type="submit" :loading="saving">ذخیره</UiButton>
        </div>
      </form>
    </UiModal>
  </div>
</template>
