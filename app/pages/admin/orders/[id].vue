<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AdminOrderDetail } from '#shared/types/commerce'
import { ORDER_STATUS_LABELS, type OrderStatus } from '#shared/utils/order-status'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const route = useRoute()
const toast = useToast()
const { can } = useAuth()
const { data, error } = await useFetch<ApiSuccess<AdminOrderDetail>>(() => `/api/v1/admin/orders/${route.params.id}`)
if (error.value || !data.value) throw createError({ statusCode: 404, fatal: true })
const order = computed(() => data.value!.data)
useSeoMeta({ title: () => `سفارش ${formatNumber(order.value.number)}`, robots: 'noindex' })

// ---------- status change ----------
const nextStatus = ref<OrderStatus | ''>('')
const note = ref('')
const trackingCode = ref('')
const saving = ref(false)
const fields = ref<Record<string, string>>({})
watch(order, () => {
  nextStatus.value = ''
  note.value = ''
  trackingCode.value = order.value.trackingCode ?? ''
}, { immediate: true })

const statusOptions = computed(() => order.value.allowedTransitions.map(s => ({ value: s, label: ORDER_STATUS_LABELS[s] })))

async function changeStatus() {
  if (!nextStatus.value) return
  if (nextStatus.value === 'cancelled' && !confirm('این سفارش لغو شود؟ موجودی کالاها بازگردانده می‌شود.')) return
  saving.value = true
  fields.value = {}
  try {
    const res = await $fetch<ApiSuccess<AdminOrderDetail>>(`/api/v1/admin/orders/${order.value.id}/status`, {
      method: 'POST',
      body: { status: nextStatus.value, note: note.value, trackingCode: trackingCode.value },
    })
    data.value = res
    toast.success('وضعیت سفارش به‌روز شد.')
  } catch (e) {
    const parsed = parseApiError(e)
    fields.value = parsed.fields
    toast.error(parsed.message)
  } finally {
    saving.value = false
  }
}

const paymentLabels = { pending: 'در انتظار', verifying: 'در حال بررسی', paid: 'موفق', failed: 'ناموفق' } as const
</script>

<template>
  <div>
    <AdminPageHeader :title="`سفارش ${formatNumber(order.number)}`" :description="`ثبت‌شده در ${formatDate(order.createdAt)}`" back="/admin/orders">
      <CommerceOrderStatusBadge :status="order.status" />
    </AdminPageHeader>

    <UiAlert v-if="order.paymentStatus === 'refund_required'" tone="danger" title="نیاز به بازگشت وجه" class="mb-6">
      مشتری مبلغ این سفارش را پرداخت کرده اما سفارش لغو یا منقضی شده است. وجه را بازگردانید یا با مشتری هماهنگ کنید.
    </UiAlert>

    <div class="grid gap-6 xl:grid-cols-[1fr_22rem]">
      <div class="flex min-w-0 flex-col gap-6">
        <UiCard>
          <h2 class="mb-2 text-lg">کالاها</h2>
          <CommerceOrderItems :items="order.items" />
          <div class="mt-4 border-t border-border pt-4">
            <CommerceOrderTotals :subtotal="order.subtotal" :shipping="order.shipping" :total="order.total" />
          </div>
        </UiCard>

        <UiCard>
          <h2 class="mb-3 text-lg">پرداخت‌ها</h2>
          <p v-if="!order.payments.length" class="text-sm text-muted">تلاشی برای پرداخت ثبت نشده است.</p>
          <ul v-else class="divide-y divide-border text-sm">
            <li v-for="p in order.payments" :key="p.id" class="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p class="font-medium">{{ p.provider }} · {{ formatPrice(p.amount) }}</p>
                <p class="text-xs text-muted">{{ formatDate(p.createdAt) }}<template v-if="p.refId"> · کد پیگیری <span dir="ltr">{{ p.refId }}</span></template><template v-if="p.cardPan"> · کارت <span dir="ltr">{{ p.cardPan }}</span></template></p>
              </div>
              <UiBadge :tone="p.status === 'paid' ? 'success' : p.status === 'failed' ? 'danger' : 'warning'">{{ paymentLabels[p.status] }}</UiBadge>
            </li>
          </ul>
        </UiCard>

        <UiCard>
          <h2 class="mb-3 text-lg">تاریخچه</h2>
          <ol class="flex flex-col gap-3 text-sm">
            <li v-for="(h, i) in [...order.history].reverse()" :key="i" class="border-s-2 border-border ps-3">
              <p class="font-medium">{{ ORDER_STATUS_LABELS[h.status] }}</p>
              <p class="text-xs text-muted">{{ formatDate(h.createdAt) }} — {{ new Date(h.createdAt).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }) }}</p>
              <p v-if="h.note" class="mt-1 text-xs text-muted">{{ h.note }}</p>
            </li>
          </ol>
        </UiCard>
      </div>

      <div class="flex flex-col gap-6">
        <UiCard v-if="can('order.manage')" class="flex flex-col gap-4">
          <h2 class="text-lg">تغییر وضعیت</h2>
          <p v-if="!statusOptions.length" class="text-sm text-muted">این سفارش در وضعیت نهایی است.</p>
          <form v-else class="flex flex-col gap-4" @submit.prevent="changeStatus">
            <UiSelect v-model="nextStatus" label="وضعیت جدید" placeholder="انتخاب کنید" :options="statusOptions" />
            <UiInput v-if="nextStatus === 'shipped'" v-model="trackingCode" label="کد رهگیری مرسوله" ltr :error="fields.trackingCode" />
            <UiTextarea v-model="note" label="یادداشت (اختیاری)" rows="2" />
            <UiButton type="submit" :loading="saving" :disabled="!nextStatus" :variant="nextStatus === 'cancelled' ? 'danger' : 'primary'">ثبت وضعیت</UiButton>
            <p class="text-xs text-muted">با ارسال یا لغو سفارش، پیامک اطلاع‌رسانی برای مشتری فرستاده می‌شود.</p>
          </form>
        </UiCard>

        <UiCard>
          <h2 class="mb-3 text-base">مشتری</h2>
          <p class="text-sm">{{ order.customerName }}</p>
          <a :href="`tel:${order.customerPhone}`" dir="ltr" class="text-sm text-primary">{{ order.customerPhone }}</a>
        </UiCard>

        <UiCard>
          <h2 class="mb-3 text-base">نشانی ارسال</h2>
          <p class="text-sm leading-7">{{ order.address.recipientName }} — <span dir="ltr">{{ order.address.recipientPhone }}</span></p>
          <p class="text-sm leading-7 text-muted">{{ order.address.province }}، {{ order.address.city }}، {{ order.address.addressLine }}</p>
          <p class="text-xs text-muted">کد پستی <span dir="ltr">{{ order.address.postalCode }}</span></p>
          <p v-if="order.trackingCode" class="mt-2 text-sm">کد رهگیری: <span dir="ltr" class="font-medium">{{ order.trackingCode }}</span></p>
        </UiCard>

        <UiCard v-if="order.note">
          <h2 class="mb-2 text-base">توضیحات مشتری</h2>
          <p class="whitespace-pre-line text-sm text-muted">{{ order.note }}</p>
        </UiCard>
      </div>
    </div>
  </div>
</template>
