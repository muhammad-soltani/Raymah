<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { CardToCardInfo, OrderDetail } from '#shared/types/commerce'
import { formatCardNumber } from '#shared/utils/bank'

/** Card-to-card on a pending order: where to transfer, then the form for the transfer details. */
const props = defineProps<{ order: OrderDetail, card: CardToCardInfo }>()
const emit = defineEmits<{ updated: [order: OrderDetail] }>()

const toast = useToast()
const latest = computed(() => props.order.payments.find(p => p.provider === 'card_to_card') ?? null)
const inReview = computed(() => latest.value?.status === 'review')
const rejected = computed(() => latest.value?.status === 'failed' && latest.value.reviewNote ? latest.value : null)

const deadline = computed(() => {
  if (!props.order.reservedUntil) return null
  return `${formatDate(props.order.reservedUntil)} ساعت ${formatTime(props.order.reservedUntil)}`
})

async function copy(value: string, what: string) {
  try {
    await navigator.clipboard.writeText(value)
    toast.success(`${what} کپی شد.`)
  } catch {
    toast.error('کپی نشد؛ آن را دستی انتخاب کنید.')
  }
}

const form = reactive({ referenceNumber: '', cardLast4: '', paidAt: '', note: '' })
const fields = ref<Record<string, string>>({})
const sending = ref(false)

async function submit() {
  sending.value = true
  fields.value = {}
  try {
    const res = await $fetch<ApiSuccess<OrderDetail>>(`/api/v1/orders/${props.order.id}/card-receipt`, { method: 'POST', body: form })
    emit('updated', res.data)
    toast.success('اطلاعات واریز ثبت شد. پس از تأیید، سفارش شما پردازش می‌شود.')
  } catch (e) {
    const parsed = parseApiError(e)
    fields.value = parsed.fields
    toast.error(Object.values(parsed.fields)[0] ?? parsed.message)
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <UiCard class="flex flex-col gap-5">
    <div class="flex items-center gap-2">
      <UiIcon name="card" :size="22" class="text-primary" />
      <h2 class="text-lg">پرداخت کارت به کارت</h2>
    </div>

    <template v-if="inReview && latest?.receipt">
      <UiAlert tone="info" title="اطلاعات واریز شما در حال بررسی است">
        پس از تأیید واریز، سفارش شما پردازش و از طریق پیامک به شما اطلاع داده می‌شود.
      </UiAlert>
      <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt class="text-muted">مبلغ</dt><dd>{{ formatPrice(latest.amount) }}</dd>
        <dt class="text-muted">شماره پیگیری</dt><dd dir="ltr" class="text-end sm:text-start">{{ latest.receipt.referenceNumber }}</dd>
        <dt class="text-muted">کارت مبدأ</dt><dd dir="ltr" class="text-end sm:text-start">**** {{ latest.receipt.cardLast4 }}</dd>
        <dt class="text-muted">زمان واریز</dt><dd>{{ latest.receipt.paidAt }}</dd>
      </dl>
    </template>

    <template v-else>
      <UiAlert v-if="rejected" tone="danger" title="واریز قبلی تأیید نشد">
        {{ rejected.reviewNote }} — لطفاً اطلاعات درست را دوباره ثبت کنید.
      </UiAlert>

      <ol class="flex flex-col gap-1 text-sm leading-7 text-muted">
        <li>۱. مبلغ <strong class="text-text">{{ formatPrice(order.total) }}</strong> را به کارت زیر واریز کنید.</li>
        <li>۲. اطلاعات واریز را در فرم پایین ثبت کنید.</li>
        <li>۳. پس از تأیید واریز، سفارش شما ارسال می‌شود.</li>
      </ol>

      <div class="rounded-lg border border-border bg-surface-muted p-4">
        <p class="text-xs text-muted">شماره کارت</p>
        <div class="mt-1 flex items-center justify-between gap-2">
          <span dir="ltr" class="text-lg font-bold tracking-wider sm:text-xl">{{ formatCardNumber(card.cardNumber) }}</span>
          <UiButton size="sm" variant="ghost" aria-label="کپی شماره کارت" @click="copy(card.cardNumber, 'شماره کارت')">
            <UiIcon name="copy" :size="18" />
          </UiButton>
        </div>
        <p class="mt-2 text-sm">به نام <strong>{{ card.holderName }}</strong><template v-if="card.bankName"> · {{ card.bankName }}</template></p>
        <div v-if="card.sheba" class="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
          <span class="min-w-0">
            <span class="block text-xs text-muted">شماره شبا</span>
            <span dir="ltr" class="block break-all text-sm">{{ card.sheba }}</span>
          </span>
          <UiButton size="sm" variant="ghost" aria-label="کپی شماره شبا" @click="copy(card.sheba, 'شماره شبا')">
            <UiIcon name="copy" :size="18" />
          </UiButton>
        </div>
      </div>
      <p v-if="card.instructions" class="whitespace-pre-line text-sm leading-7 text-muted">{{ card.instructions }}</p>
      <p v-if="deadline" class="text-sm text-warning">مهلت واریز و ثبت اطلاعات: {{ deadline }} — پس از آن سفارش لغو می‌شود.</p>

      <form class="flex flex-col gap-4 border-t border-border pt-5" novalidate @submit.prevent="submit">
        <h3 class="text-base">ثبت اطلاعات واریز</h3>
        <div class="grid gap-4 sm:grid-cols-2">
          <UiInput v-model="form.referenceNumber" label="شماره پیگیری / مرجع" inputmode="numeric" ltr hint="از رسید انتقال بانک" :error="fields.referenceNumber" />
          <UiInput v-model="form.cardLast4" label="۴ رقم آخر کارت شما" inputmode="numeric" maxlength="4" ltr :error="fields.cardLast4" />
        </div>
        <UiInput v-model="form.paidAt" label="تاریخ و ساعت واریز" placeholder="مثلاً ۱۴۰۵/۰۷/۱۲ ساعت ۱۴:۳۰" :error="fields.paidAt" />
        <UiTextarea v-model="form.note" label="توضیحات (اختیاری)" rows="2" maxlength="300" :error="fields.note" />
        <UiButton type="submit" :loading="sending">ثبت اطلاعات واریز</UiButton>
      </form>
    </template>
  </UiCard>
</template>
