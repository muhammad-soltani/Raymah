<script lang="ts" setup>
import type { AuthUser } from '#shared/types/auth'

definePageMeta({ layout: 'auth', middleware: 'guest' })
useSeoMeta({ title: 'ثبت‌نام', robots: 'noindex' })

const route = useRoute()
const { completeLogin } = useAuth()
const toast = useToast()

async function onSuccess(user: AuthUser) {
  await completeLogin(user)
  toast.success('حساب شما ساخته شد. خوش آمدید!')
  await navigateTo(safeRedirect(route.query.redirect))
}
</script>

<template>
  <UiCard class="p-6! md:p-8!">
    <h1 class="mb-1 text-2xl">ساخت حساب کاربری</h1>
    <p class="mb-6 text-sm text-muted">برای تأیید شماره موبایل، یک کد پیامکی برایتان ارسال می‌شود.</p>
    <AuthOtpForm mode="register" @success="onSuccess" />
    <p class="mt-6 text-center text-sm text-muted">
      قبلاً ثبت‌نام کرده‌اید؟
      <NuxtLink :to="{ path: '/auth/login', query: route.query }" class="text-primary hover:underline">ورود</NuxtLink>
    </p>
  </UiCard>
</template>
