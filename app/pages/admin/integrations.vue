<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AdminIntegrations, DigikalaSyncResult } from '#shared/types/admin'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'یکپارچه‌سازی', robots: 'noindex' })

const toast = useToast()
const { data, error } = await useFetch<ApiSuccess<AdminIntegrations>>('/api/v1/admin/integrations')
if (error.value || !data.value) throw createError({ statusCode: 403, fatal: true })
const info = computed(() => data.value!.data)

const form = reactive({
  torobEnabled: info.value.torob.enabled,
  dkEnabled: info.value.digikala.enabled,
  syncPrice: info.value.digikala.syncPrice,
  syncStock: info.value.digikala.syncStock,
  markup: String(info.value.digikala.priceMarkupPercent),
})
const fields = ref<Record<string, string>>({})
const saving = ref(false)

async function save() {
  saving.value = true
  fields.value = {}
  try {
    data.value = await $fetch<ApiSuccess<AdminIntegrations>>('/api/v1/admin/integrations', {
      method: 'PUT',
      body: {
        torob: { enabled: form.torobEnabled },
        digikala: { enabled: form.dkEnabled, syncPrice: form.syncPrice, syncStock: form.syncStock, priceMarkupPercent: Number(toEnglishDigits(form.markup)) || 0 },
      },
    })
    toast.success('تنظیمات ذخیره شد.')
  } catch (e) {
    const parsed = parseApiError(e)
    fields.value = parsed.fields
    toast.error(Object.values(parsed.fields)[0] ?? parsed.message)
  } finally {
    saving.value = false
  }
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('کپی شد.')
  } catch {
    toast.error('کپی نشد؛ آن را دستی انتخاب کنید.')
  }
}

// ---------- Digikala sync ----------
const result = ref<DigikalaSyncResult | null>(info.value.digikala.lastSync)
const syncing = ref<'preview' | 'push' | null>(null)

async function sync(dryRun: boolean) {
  if (!dryRun && !confirm('قیمت و موجودی در پنل دیجی‌کالا به‌روز شود؟')) return
  syncing.value = dryRun ? 'preview' : 'push'
  try {
    result.value = (await $fetch<ApiSuccess<DigikalaSyncResult>>('/api/v1/admin/integrations/digikala/sync', { method: 'POST', body: { dryRun } })).data
    if (result.value.errors.length) toast.error(`${formatNumber(result.value.errors.length)} خطا رخ داد؛ جزئیات پایین صفحه است.`)
    else toast.success(dryRun ? 'پیش‌نمایش آماده شد؛ چیزی ارسال نشد.' : 'دیجی‌کالا به‌روز شد.')
  } catch (e) {
    toast.error(parseApiError(e).message)
  } finally {
    syncing.value = null
  }
}

const when = (iso: string) => `${formatDate(iso)} — ${formatTime(iso)}`
</script>

<template>
  <form class="flex flex-col gap-6" novalidate @submit.prevent="save">
    <AdminPageHeader title="یکپارچه‌سازی" description="معرفی محصولات به ترب و همگام‌سازی قیمت و موجودی با دیجی‌کالا.">
      <UiButton type="submit" :loading="saving">ذخیره</UiButton>
    </AdminPageHeader>

    <UiCard class="flex flex-col gap-4">
      <div class="flex items-start justify-between gap-4">
        <div>
          <h2 class="text-lg">ترب</h2>
          <p class="mt-1 text-sm leading-6 text-muted">ترب محصولات، قیمت‌ها و موجودی را مستقیماً از این آدرس می‌خواند (API نسخه ۳).</p>
        </div>
        <label class="relative inline-flex shrink-0 cursor-pointer items-center">
          <input v-model="form.torobEnabled" type="checkbox" role="switch" class="peer sr-only" aria-label="فعال بودن ترب">
          <span class="h-6 w-11 rounded-full bg-border transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
          <span class="absolute start-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform peer-checked:-translate-x-5" />
        </label>
      </div>
      <UiAlert v-if="!info.torob.publicKeyConfigured" tone="warning" title="کلید عمومی ترب تنظیم نشده است">
        کلید عمومی (Public key) را از مستند API نسخه ۳ در پنل فروشگاه ترب بردارید و در فایل .env سرور با نام <span dir="ltr">NUXT_TOROB_PUBLIC_KEY</span> قرار دهید. تا آن زمان درخواست‌ها رد می‌شوند.
      </UiAlert>
      <div class="rounded-md border border-border bg-surface-muted p-3">
        <p class="text-xs text-muted">آدرس API برای ثبت در پنل ترب</p>
        <div class="mt-1 flex items-center justify-between gap-2">
          <span dir="ltr" class="min-w-0 break-all text-sm font-medium">{{ info.torob.endpointUrl }}</span>
          <UiButton size="sm" variant="ghost" aria-label="کپی آدرس" @click="copy(info.torob.endpointUrl)"><UiIcon name="copy" :size="18" /></UiButton>
        </div>
      </div>
      <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt class="text-muted">آخرین درخواست ترب</dt>
        <dd>{{ info.torob.lastRequestAt ? when(info.torob.lastRequestAt) : 'هنوز درخواستی نرسیده' }}</dd>
        <template v-if="info.torob.lastError">
          <dt class="text-muted">آخرین درخواست ردشده</dt><dd dir="auto" class="text-danger">{{ info.torob.lastError }}</dd>
        </template>
      </dl>
    </UiCard>

    <UiCard class="flex flex-col gap-4">
      <div class="flex items-start justify-between gap-4">
        <div>
          <h2 class="text-lg">دیجی‌کالا</h2>
          <p class="mt-1 text-sm leading-6 text-muted">
            قیمت و موجودی این فروشگاه هر ۱۰ دقیقه به کالاهای شما در پنل فروشندگان دیجی‌کالا ارسال می‌شود.
            هر تنوع دیجی‌کالا با تنوعی از این فروشگاه جفت می‌شود که <strong>SKU</strong> آن با «کد تأمین‌کننده» در دیجی‌کالا یکی باشد.
          </p>
        </div>
        <label class="relative inline-flex shrink-0 cursor-pointer items-center" :class="!info.digikala.tokenConfigured && 'cursor-not-allowed opacity-50'">
          <input v-model="form.dkEnabled" type="checkbox" role="switch" class="peer sr-only" :disabled="!info.digikala.tokenConfigured" aria-label="همگام‌سازی خودکار دیجی‌کالا">
          <span class="h-6 w-11 rounded-full bg-border transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
          <span class="absolute start-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform peer-checked:-translate-x-5" />
        </label>
      </div>
      <UiAlert v-if="!info.digikala.tokenConfigured" tone="warning" title="توکن دیجی‌کالا تنظیم نشده است">
        در پنل فروشندگان دیجی‌کالا (بخش API) توکن بسازید و در فایل .env سرور با نام <span dir="ltr">NUXT_DIGIKALA_API_TOKEN</span> قرار دهید.
      </UiAlert>
      <div class="flex flex-wrap gap-x-6 gap-y-3 text-sm">
        <label class="flex items-center gap-2"><input v-model="form.syncPrice" type="checkbox" class="size-4 accent-(--primary)"> ارسال قیمت</label>
        <label class="flex items-center gap-2"><input v-model="form.syncStock" type="checkbox" class="size-4 accent-(--primary)"> ارسال موجودی</label>
      </div>
      <UiInput v-model="form.markup" class="sm:max-w-xs" label="افزایش قیمت در دیجی‌کالا (درصد)" inputmode="decimal" ltr hint="مثلاً ۱۰ برای پوشش کمیسیون؛ ۰ = همان قیمت فروشگاه. به بالا تا ۱۰۰ تومان گرد می‌شود." :error="fields['digikala.priceMarkupPercent']" />
      <p class="text-xs leading-6 text-muted">پیش از روشن کردن خودکار، با «پیش‌نمایش» ببینید چه چیزهایی تغییر می‌کند (چیزی ارسال نمی‌شود). تنظیمات را قبل از آن ذخیره کنید.</p>
      <div class="flex flex-wrap gap-2">
        <UiButton variant="secondary" :disabled="!info.digikala.tokenConfigured || syncing !== null" :loading="syncing === 'preview'" @click="sync(true)">پیش‌نمایش تغییرات</UiButton>
        <UiButton :disabled="!info.digikala.tokenConfigured || syncing !== null" :loading="syncing === 'push'" @click="sync(false)">همگام‌سازی اکنون</UiButton>
      </div>

      <div v-if="result" class="flex flex-col gap-3 border-t border-border pt-4 text-sm">
        <p class="font-medium">
          {{ result.dryRun ? 'پیش‌نمایش' : 'آخرین همگام‌سازی' }} — {{ when(result.at) }}
        </p>
        <p class="text-muted">
          {{ formatNumber(result.changes.length) }} تغییر{{ result.dryRun ? ' (ارسال نشده)' : '' }} ·
          {{ formatNumber(result.unchanged) }} بدون تغییر ·
          {{ formatNumber(result.unmatched.length) }} SKU بدون جفت در دیجی‌کالا ·
          {{ formatNumber(result.withoutSku) }} تنوع بدون SKU
        </p>
        <UiAlert v-for="(e, i) in result.errors" :key="i" tone="danger"><span dir="auto">{{ e }}</span></UiAlert>
        <div v-if="result.changes.length" class="overflow-x-auto">
          <table class="w-full min-w-[32rem] text-start text-sm">
            <thead class="text-xs text-muted">
              <tr><th class="py-2 text-start font-normal">SKU</th><th class="py-2 text-start font-normal">کالا در دیجی‌کالا</th><th class="py-2 text-start font-normal">قیمت</th><th class="py-2 text-start font-normal">موجودی</th></tr>
            </thead>
            <tbody class="divide-y divide-border">
              <tr v-for="c in result.changes" :key="c.digikalaVariantId">
                <td dir="ltr" class="py-2 text-start">{{ c.sku }}</td>
                <td class="max-w-[16rem] truncate py-2">{{ c.title }}</td>
                <td class="py-2">{{ c.price ? `${formatPrice(c.price.from)} ← ${formatPrice(c.price.to)}` : '—' }}</td>
                <td class="py-2">{{ c.stock ? `${formatNumber(c.stock.from)} ← ${formatNumber(c.stock.to)}` : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <details v-if="result.unmatched.length" class="text-muted">
          <summary class="cursor-pointer">SKUهای بدون جفت در دیجی‌کالا</summary>
          <p dir="ltr" class="mt-2 break-all text-start">{{ result.unmatched.join(', ') }}</p>
        </details>
      </div>
    </UiCard>

    <div><UiButton type="submit" size="lg" :loading="saving">ذخیره</UiButton></div>
  </form>
</template>
