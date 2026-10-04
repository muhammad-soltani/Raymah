<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AdminPaymentSettings } from '#shared/types/admin'
import { formatCardNumber } from '#shared/utils/bank'
import type { PaymentMethod } from '#shared/utils/payment-methods'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'روش‌های پرداخت', robots: 'noindex' })

const toast = useToast()
const { data, error } = await useFetch<ApiSuccess<AdminPaymentSettings>>('/api/v1/admin/payment-settings')
if (error.value || !data.value) throw createError({ statusCode: 403, fatal: true })

const settings = computed(() => data.value!.data)
const enabled = reactive<Partial<Record<PaymentMethod, boolean>>>({})
const card = reactive({ cardNumber: '', holderName: '', bankName: '', sheba: '', instructions: '', reserveHours: '24' })

function load(s: AdminPaymentSettings) {
  for (const m of s.methods) enabled[m.method] = m.enabled
  Object.assign(card, { ...s.cardToCard, cardNumber: formatCardNumber(s.cardToCard.cardNumber), reserveHours: String(s.cardToCard.reserveHours) })
}
load(settings.value)

/** Card-to-card counts as set up as soon as the form has a card number and holder. */
const isConfigured = (m: AdminPaymentSettings['methods'][number]) =>
  m.method === 'card_to_card' ? Boolean(card.cardNumber.trim() && card.holderName.trim()) : m.configured
const activeCount = computed(() => settings.value.methods.filter(m => enabled[m.method] && isConfigured(m)).length)

const fields = ref<Record<string, string>>({})
const saving = ref(false)

async function save() {
  saving.value = true
  fields.value = {}
  try {
    const res = await $fetch<ApiSuccess<AdminPaymentSettings>>('/api/v1/admin/payment-settings', {
      method: 'PUT',
      body: {
        enabled: { ...enabled },
        cardToCard: { ...card, reserveHours: Number(toEnglishDigits(String(card.reserveHours))) },
      },
    })
    data.value = res
    load(res.data)
    toast.success('روش‌های پرداخت ذخیره شد.')
  } catch (e) {
    const parsed = parseApiError(e)
    fields.value = parsed.fields
    toast.error(Object.values(parsed.fields)[0] ?? parsed.message)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="flex flex-col gap-6" novalidate @submit.prevent="save">
    <AdminPageHeader title="روش‌های پرداخت" description="روش‌های فعال در صفحه تکمیل خرید به مشتری نمایش داده می‌شوند.">
      <UiButton type="submit" :loading="saving">ذخیره</UiButton>
    </AdminPageHeader>

    <UiAlert v-if="!activeCount" tone="warning" title="هیچ روش پرداختی فعال نیست">
      تا وقتی دست‌کم یک روش فعال نباشد، مشتریان نمی‌توانند سفارش ثبت کنند.
    </UiAlert>

    <UiCard>
      <ul class="divide-y divide-border">
        <li v-for="m in settings.methods" :key="m.method" class="flex items-start gap-4 py-4 first:pt-0 last:pb-0">
          <div class="min-w-0 flex-1">
            <p class="font-medium">{{ m.label }}</p>
            <p class="mt-1 text-sm leading-6 text-muted">{{ m.description }}</p>
            <p v-if="!isConfigured(m)" class="mt-2 text-xs leading-6 text-warning" dir="auto">{{ m.setupHint }}</p>
            <p v-if="fields[`enabled.${m.method}`]" class="mt-1 text-xs text-danger">{{ fields[`enabled.${m.method}`] }}</p>
          </div>
          <label class="relative inline-flex shrink-0 cursor-pointer items-center" :class="!isConfigured(m) && 'cursor-not-allowed opacity-50'">
            <input
              v-model="enabled[m.method]"
              type="checkbox"
              role="switch"
              class="peer sr-only"
              :disabled="!isConfigured(m)"
              :aria-label="`فعال بودن ${m.label}`"
            >
            <span class="h-6 w-11 rounded-full bg-border transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
            <span class="absolute start-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform peer-checked:-translate-x-5 ltr:peer-checked:translate-x-5" />
          </label>
        </li>
      </ul>
    </UiCard>

    <UiCard class="flex flex-col gap-4">
      <div>
        <h2 class="text-lg">کارت به کارت</h2>
        <p class="mt-1 text-sm text-muted">این اطلاعات پس از ثبت سفارش به مشتری نمایش داده می‌شود. هر واریز را پیش از تأیید در حساب بانکی بررسی کنید.</p>
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <UiInput v-model="card.cardNumber" label="شماره کارت" inputmode="numeric" ltr placeholder="6037 9975 0000 0000" :error="fields['cardToCard.cardNumber']" />
        <UiInput v-model="card.holderName" label="نام صاحب حساب" :error="fields['cardToCard.holderName']" />
        <UiInput v-model="card.bankName" label="نام بانک (اختیاری)" :error="fields['cardToCard.bankName']" />
        <UiInput v-model="card.sheba" label="شماره شبا (اختیاری)" ltr placeholder="IR000000000000000000000000" :error="fields['cardToCard.sheba']" />
      </div>
      <UiTextarea v-model="card.instructions" label="توضیحات برای مشتری (اختیاری)" rows="2" maxlength="500" placeholder="مثلاً: لطفاً شماره سفارش را در توضیحات انتقال بنویسید." :error="fields['cardToCard.instructions']" />
      <UiInput v-model="card.reserveHours" class="sm:max-w-xs" label="مهلت واریز (ساعت)" inputmode="numeric" ltr hint="کالاها تا این مدت برای مشتری رزرو می‌مانند؛ پس از آن سفارش لغو می‌شود." :error="fields['cardToCard.reserveHours']" />
    </UiCard>

    <div><UiButton type="submit" size="lg" :loading="saving">ذخیره</UiButton></div>
  </form>
</template>
