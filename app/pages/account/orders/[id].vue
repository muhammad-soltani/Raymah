<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { OrderDetail } from '#shared/types/commerce'
import { ORDER_STATUS_LABELS } from '#shared/utils/order-status'
import { PAYMENT_METHOD_LABELS } from '#shared/utils/payment-methods'

definePageMeta({ layout: 'account', middleware: 'auth' })

const route = useRoute()
const { data, error } = await useFetch<ApiSuccess<OrderDetail>>(() => `/api/v1/orders/${route.params.id}`)
if (error.value || !data.value) throw createError({ statusCode: 404, fatal: true })
const order = computed(() => data.value!.data)
useSeoMeta({ title: () => `سفارش ${formatNumber(order.value.number)}`, robots: 'noindex' })

const { pay, paying } = usePayOrder()
const paid = computed(() => order.value.payments.find(p => p.status === 'paid'))
const cardToCard = computed(() => order.value.status === 'pending' && order.value.cardToCard ? order.value.cardToCard : null)
const onUpdated = (updated: OrderDetail) => (data.value = { data: updated })
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <NuxtLink to="/account/orders" class="text-sm text-primary hover:underline">← سفارش‌های من</NuxtLink>
        <h1 class="mt-1 flex items-center gap-2 text-xl">
          سفارش {{ formatNumber(order.number) }}
          <CommerceOrderStatusBadge :status="order.status" />
        </h1>
        <p class="mt-1 text-sm text-muted">ثبت‌شده در {{ formatDate(order.createdAt) }}</p>
      </div>
      <UiButton v-if="order.status === 'pending' && !cardToCard" :loading="paying" @click="pay(order.id)">پرداخت سفارش</UiButton>
    </div>

    <CommerceCardToCardPanel v-if="cardToCard" :order="order" :card="cardToCard" @updated="onUpdated" />
    <UiAlert v-else-if="order.status === 'pending' && order.reservedUntil" tone="warning">
      این سفارش در انتظار پرداخت است. کالاها تا {{ formatTime(order.reservedUntil) }} برای شما رزرو شده‌اند.
    </UiAlert>
    <UiAlert v-else-if="order.status === 'failed'" tone="danger">
      پرداخت این سفارش انجام نشد. کالاها همچنان در سبد خرید شما هستند و می‌توانید دوباره سفارش دهید.
    </UiAlert>
    <UiAlert v-else-if="order.paymentStatus === 'refund_required'" tone="warning">
      مبلغ پرداختی این سفارش بازگردانده می‌شود. پشتیبانی با شما تماس خواهد گرفت.
    </UiAlert>

    <UiCard v-if="!['pending', 'failed', 'cancelled'].includes(order.status)">
      <CommerceOrderProgress :status="order.status" />
      <p v-if="order.trackingCode" class="mt-4 text-sm">
        کد رهگیری مرسوله: <span dir="ltr" class="font-medium">{{ order.trackingCode }}</span>
      </p>
    </UiCard>

    <div class="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <UiCard>
        <h2 class="mb-2 text-lg">کالاها</h2>
        <CommerceOrderItems :items="order.items" link-products />
        <div class="mt-4 border-t border-border pt-4">
          <CommerceOrderTotals :subtotal="order.subtotal" :discount="order.discount" :discount-code="order.discountCode" :shipping="order.shipping" :total="order.total" />
        </div>
      </UiCard>

      <div class="flex flex-col gap-6">
        <UiCard>
          <h2 class="mb-3 text-base">نشانی ارسال</h2>
          <p class="text-sm leading-7">{{ order.address.recipientName }}</p>
          <p class="text-sm leading-7 text-muted">{{ order.address.province }}، {{ order.address.city }}، {{ order.address.addressLine }}</p>
          <p class="text-xs text-muted">کد پستی <span dir="ltr">{{ order.address.postalCode }}</span> · <span dir="ltr">{{ order.address.recipientPhone }}</span></p>
        </UiCard>
        <UiCard v-if="paid">
          <h2 class="mb-3 text-base">پرداخت</h2>
          <dl class="grid grid-cols-2 gap-y-2 text-sm">
            <template v-if="order.paymentMethod"><dt class="text-muted">روش</dt><dd>{{ PAYMENT_METHOD_LABELS[order.paymentMethod] }}</dd></template>
            <dt class="text-muted">کد پیگیری</dt><dd dir="ltr" class="text-end">{{ paid.refId }}</dd>
            <dt class="text-muted">تاریخ</dt><dd>{{ formatDate(paid.verifiedAt ?? paid.createdAt) }}</dd>
          </dl>
        </UiCard>
        <UiCard v-if="order.note">
          <h2 class="mb-2 text-base">توضیحات شما</h2>
          <p class="whitespace-pre-line text-sm text-muted">{{ order.note }}</p>
        </UiCard>
        <UiCard>
          <h2 class="mb-3 text-base">تاریخچه</h2>
          <ol class="flex flex-col gap-3 text-sm">
            <li v-for="(h, i) in [...order.history].reverse()" :key="i" class="border-s-2 border-border ps-3">
              <p class="font-medium">{{ ORDER_STATUS_LABELS[h.status] }}</p>
              <p class="text-xs text-muted">{{ formatDate(h.createdAt) }}</p>
              <p v-if="h.note" class="mt-1 text-xs text-muted">{{ h.note }}</p>
            </li>
          </ol>
        </UiCard>
      </div>
    </div>
  </div>
</template>
