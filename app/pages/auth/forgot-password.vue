<script lang="ts" setup>
import type { AuthUser } from '#shared/types/auth'

definePageMeta({ layout: 'auth', middleware: 'guest' })
useSeoMeta({ title: 'بازیابی رمز عبور', robots: 'noindex' })

const { completeLogin } = useAuth()
const toast = useToast()

async function onSuccess(user: AuthUser) {
  await completeLogin(user)
  toast.success('رمز عبور تغییر کرد و وارد شدید.')
  await navigateTo('/account')
}
</script>

<template>
  <UiCard class="p-6! md:p-8!">
    <h1 class="mb-1 text-2xl">بازیابی رمز عبور</h1>
    <p class="mb-6 text-sm text-muted">
      شماره موبایل حساب خود را وارد کنید تا کد تأیید برایتان ارسال شود. پس از تغییر رمز، از همه دستگاه‌های دیگر خارج می‌شوید.
    </p>
    <AuthOtpForm mode="reset" @success="onSuccess" />
    <p class="mt-6 text-center text-sm">
      <NuxtLink to="/auth/login" class="text-primary hover:underline">بازگشت به صفحه ورود</NuxtLink>
    </p>
  </UiCard>
</template>
