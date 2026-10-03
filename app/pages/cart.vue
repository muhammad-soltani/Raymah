<script lang="ts" setup>
useSeoMeta({ title: 'سبد خرید', robots: 'noindex' })

const { cart, refresh, setQuantity, remove } = useCart()
const { loggedIn } = useAuth()
const store = useStoreConfig()
const toast = useToast()
const busy = ref(false)

onMounted(refresh)

async function run(action: () => Promise<void>) {
  busy.value = true
  try {
    await action()
  } catch (error) {
    toast.error(parseApiError(error).message)
    await refresh()
  } finally {
    busy.value = false
  }
}

const checkoutTo = computed(() => (loggedIn.value ? '/checkout' : { path: '/auth/login', query: { redirect: '/checkout' } }))
</script>

<template>
  <div class="container-page py-8 md:py-12">
    <h1 class="mb-6 text-2xl md:text-3xl">سبد خرید</h1>

    <UiLoadingState v-if="!cart" />
    <UiCard v-else-if="!cart.lines.length">
      <UiEmptyState icon="cart" title="سبد خرید شما خالی است" description="محصولات دست‌دوز ما را ببینید و هر کدام را دوست داشتید به سبد اضافه کنید.">
        <UiButton to="/products">مشاهده محصولات</UiButton>
      </UiEmptyState>
    </UiCard>

    <div v-else class="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
      <UiCard>
        <ul class="divide-y divide-border">
          <li v-for="line in cart.lines" :key="line.variantId">
            <CommerceCartLine
              :line="line"
              :busy="busy"
              @quantity="q => run(() => setQuantity(line.variantId, q))"
              @remove="run(() => remove(line.variantId))"
            />
          </li>
        </ul>
      </UiCard>

      <UiCard class="flex flex-col gap-4 lg:sticky lg:top-28">
        <h2 class="text-lg">خلاصه سفارش</h2>
        <CommerceOrderTotals :subtotal="cart.subtotal" :shipping="cart.shipping" :total="cart.total" :free-over="store.shipping.freeOver" />
        <UiAlert v-if="cart.blocked" tone="warning">برای ادامه، کالاهای ناموجود را از سبد حذف کنید.</UiAlert>
        <UiButton size="lg" block :to="cart.blocked ? undefined : checkoutTo" :disabled="cart.blocked || busy">
          ادامه و ثبت سفارش
        </UiButton>
        <p v-if="!loggedIn" class="text-center text-xs text-muted">برای ثبت سفارش وارد حساب خود شوید؛ سبد خرید شما حفظ می‌شود.</p>
        <NuxtLink to="/products" class="text-center text-sm text-primary hover:underline">ادامه خرید</NuxtLink>
      </UiCard>
    </div>
  </div>
</template>
