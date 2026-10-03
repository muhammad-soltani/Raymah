<script lang="ts" setup>
definePageMeta({ layout: 'account', middleware: 'auth' })
useSeoMeta({ title: 'حساب کاربری', robots: 'noindex' })

const { user, displayName } = useAuth()
const profileIncomplete = computed(() => !user.value?.firstName || !user.value?.lastName)

const shortcuts = [
  { to: '/account/orders', title: 'سفارش‌های من', text: 'پیگیری وضعیت سفارش‌ها' },
  { to: '/account/addresses', title: 'نشانی‌ها', text: 'مدیریت نشانی‌های ارسال' },
  { to: '/account/settings', title: 'امنیت', text: 'رمز عبور و دستگاه‌های فعال' },
]
</script>

<template>
  <div class="flex flex-col gap-6">
    <div>
      <h1 class="text-2xl">سلام، {{ displayName }}</h1>
      <p class="mt-1 text-sm text-muted">از اینجا سفارش‌ها و اطلاعات حساب خود را مدیریت کنید.</p>
    </div>

    <UiAlert v-if="profileIncomplete" tone="info" title="اطلاعات حساب کامل نیست">
      برای ثبت سفارش، نام و نام خانوادگی خود را
      <NuxtLink to="/account/profile" class="font-medium text-primary underline">تکمیل کنید</NuxtLink>.
    </UiAlert>

    <ul class="grid gap-4 sm:grid-cols-3">
      <li v-for="s in shortcuts" :key="s.to">
        <NuxtLink :to="s.to" class="block h-full rounded-lg border border-border bg-surface p-5 shadow-card transition-colors hover:border-primary/40">
          <p class="font-medium">{{ s.title }}</p>
          <p class="mt-1 text-sm text-muted">{{ s.text }}</p>
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>
