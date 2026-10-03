<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AuthUser } from '#shared/types/auth'

definePageMeta({ layout: 'account', middleware: 'auth' })
useSeoMeta({ title: 'اطلاعات حساب', robots: 'noindex' })

const { user, setUser } = useAuth()
const toast = useToast()

const form = reactive({
  firstName: user.value?.firstName ?? '',
  lastName: user.value?.lastName ?? '',
  email: user.value?.email ?? '',
})
const loading = ref(false)
const fields = ref<Record<string, string>>({})

async function save() {
  loading.value = true
  fields.value = {}
  try {
    const res = await $fetch<ApiSuccess<AuthUser>>('/api/v1/users/me', { method: 'PATCH', body: form })
    setUser(res.data)
    toast.success('اطلاعات حساب ذخیره شد.')
  } catch (error) {
    const parsed = parseApiError(error)
    fields.value = parsed.fields
    if (!Object.keys(parsed.fields).length) toast.error(parsed.message)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <UiCard>
    <h1 class="mb-6 text-xl">اطلاعات حساب</h1>
    <form class="flex max-w-xl flex-col gap-4" novalidate @submit.prevent="save">
      <div class="grid gap-4 sm:grid-cols-2">
        <UiInput v-model="form.firstName" label="نام" autocomplete="given-name" required :error="fields.firstName" />
        <UiInput v-model="form.lastName" label="نام خانوادگی" autocomplete="family-name" required :error="fields.lastName" />
      </div>
      <UiInput :model-value="user?.phone" label="شماره موبایل" ltr disabled hint="شماره موبایل شناسه حساب شماست و قابل تغییر نیست." />
      <UiInput v-model="form.email" label="ایمیل (اختیاری)" type="email" autocomplete="email" ltr :error="fields.email" />
      <div>
        <UiButton type="submit" :loading="loading">ذخیره تغییرات</UiButton>
      </div>
    </form>
  </UiCard>
</template>
