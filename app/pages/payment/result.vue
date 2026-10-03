<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { OrderDetail } from '#shared/types/commerce'

useSeoMeta({ title: 'نتیجه پرداخت', robots: 'noindex' })

const route = useRoute()
const orderId = typeof route.query.order === 'string' ? route.query.order : ''
const { loggedIn } = useAuth()
const { refresh: refreshCart } = useCart()
const { pay, paying } = usePayOrder()

const { data, status, refresh } = await useFetch<ApiSuccess<OrderDetail>>(() => `/api/v1/orders/${orderId}`, {
  key: `payment-result:${orderId}`,
  immediate: Boolean(orderId && loggedIn.value),
})
const order = computed(() => data.value?.data ?? null)
const lastPayment = computed(() => order.value?.payments[0] ?? null)

// A paid order has removed its items from the cart.
onMounted(refreshCart)

const outcome = computed<'success' | 'failed' | 'checking' | 'unknown'>(() => {
  const o = order.value
  if (!o) return 'unknown'
  if (o.paymentStatus === 'paid' || o.paymentStatus === 'refund_required') return o.status === 'failed' ? 'failed' : 'success'
  if (o.status === 'pending') return lastPayment.value?.status === 'verifying' || lastPayment.value?.status === 'pending' ? 'checking' : 'failed'
  return 'failed'
})
</script>

<template>
  <div class="container-page flex justify-center py-12 md:py-20">
    <UiCard class="w-full max-w-lg text-center">
      <UiLoadingState v-if="status === 'pending'" label="در حال بررسی پرداخت…" />

      <template v-else-if="outcome === 'success' && order">
        <div class="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-success/12 text-success"><UiIcon name="check" :size="32" /></div>
        <h1 class="text-2xl">پرداخت موفق بود</h1>
        <p class="mt-2 text-muted">سفارش شما با شماره <strong class="text-text">{{ formatNumber(order.number) }}</strong> ثبت شد. از خرید شما سپاسگزاریم.</p>
        <p v-if="lastPayment?.refId" class="mt-2 text-sm text-muted">کد پیگیری پرداخت: <span dir="ltr" class="font-medium text-text">{{ lastPayment.refId }}</span></p>
        <UiAlert v-if="order.paymentStatus === 'refund_required'" tone="warning" class="mt-4 text-start">
          پرداخت شما پس از پایان مهلت سفارش انجام شد. پشتیبانی برای تأیید یا بازگشت وجه با شما تماس می‌گیرد.
        </UiAlert>
        <div class="mt-6 flex flex-wrap justify-center gap-2">
          <UiButton :to="`/account/orders/${order.id}`">مشاهده سفارش</UiButton>
          <UiButton variant="secondary" to="/products">ادامه خرید</UiButton>
        </div>
      </template>

      <template v-else-if="outcome === 'checking' && order">
        <div class="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-warning/12 text-warning"><UiIcon name="info" :size="32" /></div>
        <h1 class="text-2xl">در انتظار تأیید پرداخت</h1>
        <p class="mt-2 text-muted">پرداخت سفارش {{ formatNumber(order.number) }} هنوز تأیید نشده است. اگر مبلغی از حساب شما کسر شده، چند لحظه بعد دوباره بررسی کنید.</p>
        <div class="mt-6 flex flex-wrap justify-center gap-2">
          <UiButton variant="secondary" @click="refresh()">بررسی دوباره</UiButton>
          <UiButton :loading="paying" @click="pay(order.id)">پرداخت دوباره</UiButton>
        </div>
      </template>

      <template v-else-if="outcome === 'failed'">
        <div class="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-danger/12 text-danger"><UiIcon name="close" :size="32" /></div>
        <h1 class="text-2xl">پرداخت ناموفق بود</h1>
        <p class="mt-2 text-muted">
          پرداخت انجام نشد یا لغو شد. کالاها هنوز در سبد خرید شما هستند. اگر مبلغی از حساب شما کسر شده باشد، طبق قوانین بانکی حداکثر ظرف ۷۲ ساعت بازمی‌گردد.
        </p>
        <div class="mt-6 flex flex-wrap justify-center gap-2">
          <UiButton to="/cart">بازگشت به سبد خرید</UiButton>
          <UiButton v-if="order" variant="secondary" :to="`/account/orders/${order.id}`">جزئیات سفارش</UiButton>
        </div>
      </template>

      <template v-else>
        <h1 class="text-2xl">وضعیت پرداخت</h1>
        <p class="mt-2 text-muted">
          {{ loggedIn ? 'سفارشی با این مشخصات پیدا نشد.' : 'برای دیدن نتیجه پرداخت وارد حساب خود شوید.' }}
        </p>
        <div class="mt-6 flex justify-center gap-2">
          <UiButton v-if="!loggedIn" :to="{ path: '/auth/login', query: { redirect: route.fullPath } }">ورود</UiButton>
          <UiButton variant="secondary" to="/account/orders">سفارش‌های من</UiButton>
        </div>
      </template>
    </UiCard>
  </div>
</template>
