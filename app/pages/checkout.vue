<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { Address } from '#shared/types/auth'
import type { CartView, CheckoutPaymentMethod, CheckoutResult } from '#shared/types/commerce'
import type { PaymentMethod } from '#shared/utils/payment-methods'

definePageMeta({ middleware: 'auth' })
useSeoMeta({ title: 'تکمیل خرید', robots: 'noindex' })

const toast = useToast()
const store = useStoreConfig()
const { cart } = useCart()

const [{ data: cartData, refresh: refreshCart }, { data: addressData, refresh: refreshAddresses }, { data: methodData, refresh: refreshMethods }] = await Promise.all([
  useFetch<ApiSuccess<CartView>>('/api/v1/cart', { key: 'checkout-cart' }),
  useFetch<ApiSuccess<Address[]>>('/api/v1/users/me/addresses', { key: 'checkout-addresses' }),
  useFetch<ApiSuccess<CheckoutPaymentMethod[]>>('/api/v1/checkout/payment-methods', { key: 'checkout-methods' }),
])
const view = computed(() => cartData.value?.data ?? null)
watch(view, v => v && (cart.value = v), { immediate: true })
const addresses = computed(() => addressData.value?.data ?? [])
const methods = computed(() => methodData.value?.data ?? [])
const paymentMethod = ref<PaymentMethod | ''>(methods.value.find(m => m.available)?.method ?? '')
// Keep a valid choice when the list changes (e.g. the cart total moved out of a credit limit).
watch(methods, (list) => {
  if (!list.some(m => m.method === paymentMethod.value && m.available)) paymentMethod.value = list.find(m => m.available)?.method ?? ''
})
const isCardToCard = computed(() => paymentMethod.value === 'card_to_card')

const addressId = ref(addresses.value.find(a => a.isDefault)?.id ?? addresses.value[0]?.id ?? '')
const note = ref('')
const addressOpen = ref(false)

async function onAddressSaved(address: Address) {
  addressOpen.value = false
  await refreshAddresses()
  addressId.value = address.id
}

const submitting = ref(false)
const formError = ref('')

async function placeOrder() {
  formError.value = ''
  if (!addressId.value) {
    formError.value = 'یک نشانی برای ارسال انتخاب یا اضافه کنید.'
    return
  }
  if (!paymentMethod.value) {
    formError.value = 'یک روش پرداخت انتخاب کنید.'
    return
  }
  submitting.value = true
  try {
    const res = await $fetch<ApiSuccess<CheckoutResult>>('/api/v1/orders', {
      method: 'POST',
      body: { addressId: addressId.value, paymentMethod: paymentMethod.value, note: note.value },
    })
    if (res.data.redirectUrl.startsWith('/')) {
      // Card-to-card: the order page shows where to transfer and takes the transfer details.
      await refreshCart()
      await navigateTo(res.data.redirectUrl)
    } else {
      // Leave the app for the payment gateway; it returns to /api/v1/payments/callback/<gateway>.
      window.location.href = res.data.redirectUrl
    }
  } catch (error) {
    const parsed = parseApiError(error)
    formError.value = parsed.message
    toast.error(parsed.message)
    await Promise.all([refreshCart(), refreshMethods()])
    submitting.value = false
  }
}
</script>

<template>
  <div class="container-page py-8 md:py-12">
    <CatalogBreadcrumbs class="mb-4" :items="[{ name: 'سبد خرید', to: '/cart' }, { name: 'تکمیل خرید', to: '/checkout' }]" />
    <h1 class="mb-6 text-2xl md:text-3xl">تکمیل خرید</h1>

    <UiCard v-if="!view?.lines.length">
      <UiEmptyState icon="cart" title="سبد خرید شما خالی است" description="برای ثبت سفارش، ابتدا محصولی به سبد اضافه کنید.">
        <UiButton to="/products">مشاهده محصولات</UiButton>
      </UiEmptyState>
    </UiCard>

    <div v-else class="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
      <div class="flex flex-col gap-6">
        <UiAlert v-if="formError" tone="danger">{{ formError }}</UiAlert>
        <UiAlert v-if="view.blocked" tone="warning" title="برخی کالاها ناموجود شده‌اند">
          لطفاً به <NuxtLink to="/cart" class="font-medium underline">سبد خرید</NuxtLink> برگردید و آن‌ها را حذف کنید.
        </UiAlert>

        <UiCard>
          <div class="mb-4 flex items-center justify-between gap-2">
            <h2 class="text-lg">نشانی ارسال</h2>
            <UiButton size="sm" variant="secondary" @click="addressOpen = true">نشانی جدید</UiButton>
          </div>
          <p v-if="!addresses.length" class="text-sm text-muted">هنوز نشانی ثبت نکرده‌اید. برای ادامه یک نشانی اضافه کنید.</p>
          <fieldset v-else class="flex flex-col gap-3">
            <legend class="sr-only">انتخاب نشانی</legend>
            <label
              v-for="a in addresses"
              :key="a.id"
              class="flex cursor-pointer gap-3 rounded-md border p-4 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring"
              :class="addressId === a.id ? 'border-primary bg-accent/40' : 'border-border hover:border-primary/40'"
            >
              <input v-model="addressId" type="radio" name="address" :value="a.id" class="mt-1 size-4 accent-(--primary)">
              <span class="flex flex-col gap-1 text-sm">
                <span class="font-medium">{{ a.title }} — {{ a.recipientName }}</span>
                <span class="leading-7 text-muted">{{ a.province }}، {{ a.city }}، {{ a.addressLine }}</span>
                <span class="text-xs text-muted">کد پستی <span dir="ltr">{{ a.postalCode }}</span> · <span dir="ltr">{{ a.recipientPhone }}</span></span>
              </span>
            </label>
          </fieldset>
        </UiCard>

        <UiCard>
          <h2 class="mb-4 text-lg">کالاها</h2>
          <ul class="divide-y divide-border">
            <li v-for="line in view.lines" :key="line.variantId" class="flex items-center gap-3 py-3 text-sm">
              <div class="size-14 shrink-0 overflow-hidden rounded-md bg-surface-muted">
                <CatalogMediaImage v-if="line.image" :media="line.image" size="thumb" sizes="56px" alt="" class="size-full object-cover" />
              </div>
              <div class="min-w-0 flex-1">
                <p class="font-medium">{{ line.productName }}</p>
                <p class="text-xs text-muted">{{ [line.variantLabel, `${formatNumber(line.quantity)} عدد`].filter(Boolean).join(' · ') }}</p>
              </div>
              <p class="shrink-0">{{ formatPrice(line.lineTotal) }}</p>
            </li>
          </ul>
        </UiCard>

        <UiCard>
          <h2 class="mb-4 text-lg">روش پرداخت</h2>
          <UiAlert v-if="!methods.length" tone="warning">در حال حاضر امکان پرداخت فعال نیست. لطفاً بعداً تلاش کنید یا با فروشگاه تماس بگیرید.</UiAlert>
          <fieldset v-else class="flex flex-col gap-3">
            <legend class="sr-only">انتخاب روش پرداخت</legend>
            <label
              v-for="m in methods"
              :key="m.method"
              class="flex gap-3 rounded-md border p-4 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring"
              :class="[
                !m.available ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                paymentMethod === m.method ? 'border-primary bg-accent/40' : 'border-border hover:border-primary/40',
              ]"
            >
              <input v-model="paymentMethod" type="radio" name="payment-method" :value="m.method" :disabled="!m.available" class="mt-1 size-4 accent-(--primary)">
              <span class="flex flex-col gap-1 text-sm">
                <span class="font-medium">{{ m.label }}</span>
                <span class="leading-6 text-muted">{{ m.description }}</span>
                <span v-if="m.note" class="text-xs" :class="m.available ? 'text-primary' : 'text-muted'">{{ m.note }}</span>
              </span>
            </label>
          </fieldset>
        </UiCard>

        <UiCard>
          <UiTextarea v-model="note" label="توضیحات سفارش (اختیاری)" placeholder="مثلاً رنگ نخ گلدوزی یا زمان مناسب تحویل" rows="3" maxlength="500" />
        </UiCard>
      </div>

      <UiCard class="flex flex-col gap-4 lg:sticky lg:top-28">
        <h2 class="text-lg">پرداخت</h2>
        <CommerceOrderTotals :subtotal="view.subtotal" :shipping="view.shipping" :total="view.total" :free-over="store.shipping.freeOver" />
        <UiButton size="lg" block :loading="submitting" :disabled="view.blocked || !addresses.length || !paymentMethod" @click="placeOrder">
          {{ isCardToCard ? 'ثبت سفارش' : `پرداخت ${formatPrice(view.total)}` }}
        </UiButton>
        <p class="text-center text-xs leading-6 text-muted">
          <template v-if="isCardToCard">پس از ثبت سفارش، شماره کارت فروشگاه نمایش داده می‌شود. پس از واریز، اطلاعات آن را در صفحه سفارش ثبت کنید.</template>
          <template v-else>با زدن دکمه پرداخت به درگاه امن پرداخت منتقل می‌شوید. کالاها تا ۳۰ دقیقه برای شما رزرو می‌شوند.</template>
        </p>
      </UiCard>
    </div>

    <UiModal v-model:open="addressOpen" title="نشانی جدید">
      <AccountAddressForm v-if="addressOpen" @saved="onAddressSaved" @cancel="addressOpen = false" />
    </UiModal>
  </div>
</template>
