<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AuthUser } from '#shared/types/auth'

definePageMeta({ layout: 'auth', middleware: 'guest' })
useSeoMeta({ title: 'ورود', robots: 'noindex' })

const route = useRoute()
const { completeLogin } = useAuth()
const toast = useToast()

const method = ref<'otp' | 'password'>('otp')

async function onSuccess(user: AuthUser) {
  await completeLogin(user)
  toast.success('خوش آمدید!')
  await navigateTo(safeRedirect(route.query.redirect))
}

// Password login
const phone = ref('')
const password = ref('')
const loading = ref(false)
const formError = ref('')
const fields = ref<Record<string, string>>({})

async function loginWithPassword() {
  loading.value = true
  formError.value = ''
  fields.value = {}
  try {
    const res = await $fetch<ApiSuccess<{ user: AuthUser }>>('/api/v1/auth/login', {
      method: 'POST',
      body: { phone: phone.value, password: password.value },
    })
    await onSuccess(res.data.user)
  } catch (error) {
    const parsed = parseApiError(error)
    fields.value = parsed.fields
    formError.value = Object.keys(parsed.fields).length ? '' : parsed.message
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <UiCard class="p-6! md:p-8!">
    <h1 class="mb-1 text-2xl">ورود به حساب</h1>
    <p class="mb-6 text-sm text-muted">اگر حساب ندارید، با ورود شماره موبایل حساب شما ساخته می‌شود.</p>

    <div role="tablist" aria-label="روش ورود" class="mb-6 grid grid-cols-2 gap-1 rounded-md bg-surface-muted p-1 text-sm">
      <button
        type="button"
        role="tab"
        :aria-selected="method === 'otp'"
        class="rounded-sm py-2 transition-colors"
        :class="method === 'otp' ? 'bg-surface font-medium shadow-card' : 'text-muted'"
        @click="method = 'otp'"
      >
        کد یک‌بار مصرف
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="method === 'password'"
        class="rounded-sm py-2 transition-colors"
        :class="method === 'password' ? 'bg-surface font-medium shadow-card' : 'text-muted'"
        @click="method = 'password'"
      >
        رمز عبور
      </button>
    </div>

    <AuthOtpForm v-if="method === 'otp'" mode="login" @success="onSuccess" />

    <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="loginWithPassword">
      <UiAlert v-if="formError" tone="danger">{{ formError }}</UiAlert>
      <UiInput v-model="phone" label="شماره موبایل" type="tel" autocomplete="tel" placeholder="09xxxxxxxxx" ltr required :error="fields.phone" />
      <UiInput v-model="password" label="رمز عبور" type="password" autocomplete="current-password" required :error="fields.password" />
      <NuxtLink to="/auth/forgot-password" class="-mt-2 self-start text-sm text-primary hover:underline">رمز عبور را فراموش کرده‌ام</NuxtLink>
      <UiButton type="submit" size="lg" block :loading="loading">ورود</UiButton>
    </form>

    <p class="mt-6 text-center text-sm text-muted">
      حساب کاربری ندارید؟
      <NuxtLink :to="{ path: '/auth/register', query: route.query }" class="text-primary hover:underline">ثبت‌نام</NuxtLink>
    </p>
  </UiCard>
</template>
