<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AdminRole } from '#shared/types/admin'
import { ALL_PERMISSIONS, PERMISSIONS, type Permission } from '#shared/utils/permissions'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'نقش‌ها و دسترسی‌ها', robots: 'noindex' })

const toast = useToast()
const { can } = useAuth()
const { data, status, refresh } = await useFetch<ApiSuccess<AdminRole[]>>('/api/v1/admin/roles', { key: 'admin-roles' })

const formOpen = ref(false)
const editing = ref<AdminRole | null>(null)
const name = ref('')
const perms = ref<Permission[]>([])
const saving = ref(false)
const fields = ref<Record<string, string>>({})

function openForm(role: AdminRole | null) {
  editing.value = role
  name.value = role?.name ?? ''
  perms.value = role ? [...role.permissions] : ['admin.access']
  fields.value = {}
  formOpen.value = true
}

async function save() {
  saving.value = true
  fields.value = {}
  try {
    const body = { name: name.value, permissions: perms.value }
    if (editing.value) await $fetch(`/api/v1/admin/roles/${editing.value.id}`, { method: 'PUT', body })
    else await $fetch('/api/v1/admin/roles', { method: 'POST', body })
    toast.success('نقش ذخیره شد.')
    formOpen.value = false
    await refresh()
  } catch (e) {
    const parsed = parseApiError(e)
    fields.value = parsed.fields
    toast.error(parsed.message)
  } finally {
    saving.value = false
  }
}

async function remove(role: AdminRole) {
  if (!confirm(`نقش «${role.name}» حذف شود؟ ${role.userCount ? `${formatNumber(role.userCount)} کاربر این نقش را از دست می‌دهند.` : ''}`)) return
  try {
    await $fetch(`/api/v1/admin/roles/${role.id}`, { method: 'DELETE' })
    toast.success('نقش حذف شد.')
    await refresh()
  } catch (e) {
    toast.error(parseApiError(e).message)
  }
}
</script>

<template>
  <div>
    <AdminPageHeader title="نقش‌ها و دسترسی‌ها" description="برای همکاران نقش بسازید و فقط دسترسی‌های لازم را بدهید." back="/admin/users">
      <UiButton v-if="can('role.manage')" @click="openForm(null)">نقش جدید</UiButton>
    </AdminPageHeader>

    <UiLoadingState v-if="status === 'pending' && !data" />
    <ul v-else class="grid gap-4 lg:grid-cols-2">
      <li v-for="role in data?.data" :key="role.id">
        <UiCard class="flex h-full flex-col gap-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-base">{{ role.name }}</h2>
            <div class="flex items-center gap-2">
              <UiBadge v-if="role.isSystem">پیش‌فرض</UiBadge>
              <span class="text-xs text-muted">{{ formatNumber(role.userCount) }} کاربر</span>
            </div>
          </div>
          <p v-if="role.key === 'admin'" class="text-sm text-muted">دسترسی کامل به همه بخش‌ها.</p>
          <p v-else-if="role.key === 'user'" class="text-sm text-muted">مشتری فروشگاه؛ بدون دسترسی به پنل مدیریت.</p>
          <ul v-else class="flex flex-wrap gap-1.5">
            <li v-for="p in role.permissions" :key="p"><UiBadge tone="primary">{{ PERMISSIONS[p] }}</UiBadge></li>
          </ul>
          <div v-if="!role.isSystem && can('role.manage')" class="mt-auto flex gap-2 pt-2">
            <UiButton size="sm" variant="secondary" @click="openForm(role)">ویرایش</UiButton>
            <UiButton size="sm" variant="ghost" class="text-danger" @click="remove(role)">حذف</UiButton>
          </div>
        </UiCard>
      </li>
    </ul>

    <UiModal v-model:open="formOpen" :title="editing ? 'ویرایش نقش' : 'نقش جدید'">
      <form class="flex flex-col gap-4" novalidate @submit.prevent="save">
        <UiInput v-model="name" label="نام نقش" placeholder="مثلاً مدیر محصولات" :error="fields.name" />
        <fieldset class="flex flex-col gap-2">
          <legend class="mb-2 text-sm font-medium">دسترسی‌ها</legend>
          <label v-for="p in ALL_PERMISSIONS" :key="p" class="flex items-center gap-2 text-sm">
            <input v-model="perms" type="checkbox" :value="p" class="size-4 accent-(--primary)">
            {{ PERMISSIONS[p] }}
          </label>
          <p v-if="!perms.includes('admin.access')" class="text-xs text-warning">بدون «ورود به پنل مدیریت»، این نقش وارد پنل نمی‌شود.</p>
        </fieldset>
        <div class="flex justify-end gap-2">
          <UiButton variant="ghost" @click="formOpen = false">انصراف</UiButton>
          <UiButton type="submit" :loading="saving">ذخیره</UiButton>
        </div>
      </form>
    </UiModal>
  </div>
</template>
