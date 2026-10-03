<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { SessionInfo } from '#shared/types/auth'

definePageMeta({ layout: 'account', middleware: 'auth' })
useSeoMeta({ title: 'امنیت و تنظیمات', robots: 'noindex' })

const { user, refresh: refreshUser } = useAuth()
const toast = useToast()
const colorMode = useColorMode()

// --- Password ---
const currentPassword = ref('')
const newPassword = ref('')
const pwLoading = ref(false)
const pwFields = ref<Record<string, string>>({})

async function savePassword() {
  pwLoading.value = true
  pwFields.value = {}
  try {
    await $fetch('/api/v1/users/me/password', {
      method: 'POST',
      body: { currentPassword: currentPassword.value || undefined, newPassword: newPassword.value },
    })
    currentPassword.value = ''
    newPassword.value = ''
    toast.success('رمز عبور ذخیره شد. از سایر دستگاه‌ها خارج شدید.')
    await Promise.all([refreshUser(), refreshSessions()])
  } catch (error) {
    const parsed = parseApiError(error)
    pwFields.value = parsed.fields
    if (!Object.keys(parsed.fields).length) toast.error(parsed.message)
  } finally {
    pwLoading.value = false
  }
}

// --- Sessions ---
const fetch = useRequestFetch()
const { data: sessions, status, refresh: refreshSessions } = await useAsyncData('my-sessions', () =>
  fetch<ApiSuccess<SessionInfo[]>>('/api/v1/users/me/sessions').then(r => r.data))
const othersCount = computed(() => sessions.value?.filter(s => !s.current).length ?? 0)
const revoking = ref(false)

async function revokeOthers() {
  revoking.value = true
  try {
    await $fetch('/api/v1/users/me/sessions', { method: 'DELETE' })
    toast.success('از سایر دستگاه‌ها خارج شدید.')
    await refreshSessions()
  } catch (error) {
    toast.error(parseApiError(error).message)
  } finally {
    revoking.value = false
  }
}

function describeDevice(ua: string | null) {
  if (!ua) return 'دستگاه نامشخص'
  const os = /Android/i.test(ua) ? 'اندروید' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'ویندوز' : /Mac OS/i.test(ua) ? 'مک' : /Linux/i.test(ua) ? 'لینوکس' : ''
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'مرورگر'
  return [browser, os].filter(Boolean).join(' — ')
}

const themeOptions = [
  { value: 'system', label: 'مطابق سیستم' },
  { value: 'light', label: 'روشن' },
  { value: 'dark', label: 'تاریک' },
]
</script>

<template>
  <div class="flex flex-col gap-6">
    <h1 class="text-xl">امنیت و تنظیمات</h1>

    <UiCard>
      <h2 class="mb-1 text-lg">{{ user?.hasPassword ? 'تغییر رمز عبور' : 'تعیین رمز عبور' }}</h2>
      <p class="mb-5 text-sm text-muted">
        {{ user?.hasPassword ? 'پس از تغییر رمز، از سایر دستگاه‌ها خارج می‌شوید.' : 'تعیین رمز اختیاری است؛ همیشه می‌توانید با کد پیامکی وارد شوید.' }}
      </p>
      <form class="flex max-w-md flex-col gap-4" novalidate @submit.prevent="savePassword">
        <UiInput
          v-if="user?.hasPassword"
          v-model="currentPassword"
          label="رمز عبور فعلی"
          type="password"
          autocomplete="current-password"
          :error="pwFields.currentPassword"
        />
        <UiInput v-model="newPassword" label="رمز عبور جدید" type="password" autocomplete="new-password" hint="حداقل ۸ کاراکتر" :error="pwFields.newPassword" />
        <div>
          <UiButton type="submit" :loading="pwLoading">ذخیره رمز عبور</UiButton>
        </div>
      </form>
    </UiCard>

    <UiCard>
      <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-lg">دستگاه‌های فعال</h2>
          <p class="text-sm text-muted">دستگاه‌هایی که با حساب شما وارد شده‌اند.</p>
        </div>
        <UiButton v-if="othersCount > 0" size="sm" variant="secondary" :loading="revoking" @click="revokeOthers">
          خروج از سایر دستگاه‌ها
        </UiButton>
      </div>
      <UiLoadingState v-if="status === 'pending'" />
      <UiErrorState v-else-if="status === 'error'" @retry="refreshSessions()" />
      <ul v-else class="divide-y divide-border">
        <li v-for="s in sessions" :key="s.id" class="flex items-center justify-between gap-4 py-3 text-sm">
          <div>
            <p class="font-medium">{{ describeDevice(s.userAgent) }}</p>
            <p class="text-xs text-muted">آخرین فعالیت: {{ formatDate(s.lastSeenAt) }}</p>
          </div>
          <UiBadge v-if="s.current" tone="success">همین دستگاه</UiBadge>
        </li>
      </ul>
    </UiCard>

    <UiCard>
      <h2 class="mb-4 text-lg">ظاهر سایت</h2>
      <div class="max-w-xs">
        <UiSelect v-model="colorMode.preference" label="پوسته" :options="themeOptions" />
      </div>
    </UiCard>
  </div>
</template>
