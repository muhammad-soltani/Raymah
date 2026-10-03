<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { Address } from '#shared/types/auth'

definePageMeta({ layout: 'account', middleware: 'auth' })
useSeoMeta({ title: 'نشانی‌ها', robots: 'noindex' })

const toast = useToast()
const fetch = useRequestFetch()
const { data, status, refresh } = await useAsyncData('my-addresses', () =>
  fetch<ApiSuccess<Address[]>>('/api/v1/users/me/addresses').then(r => r.data))

const formOpen = ref(false)
const editing = ref<Address | null>(null)
const deleting = ref<Address | null>(null)
const deleteOpen = computed({
  get: () => deleting.value !== null,
  set: (v) => { if (!v) deleting.value = null },
})
const deleteLoading = ref(false)

function openCreate() {
  editing.value = null
  formOpen.value = true
}

function openEdit(address: Address) {
  editing.value = address
  formOpen.value = true
}

async function onSaved() {
  formOpen.value = false
  toast.success('نشانی ذخیره شد.')
  await refresh()
}

async function confirmDelete() {
  if (!deleting.value) return
  deleteLoading.value = true
  try {
    await $fetch(`/api/v1/users/me/addresses/${deleting.value.id}`, { method: 'DELETE' })
    toast.success('نشانی حذف شد.')
    deleting.value = null
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  } finally {
    deleteLoading.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between gap-4">
      <h1 class="text-xl">نشانی‌ها</h1>
      <UiButton v-if="data?.length" size="sm" @click="openCreate">افزودن نشانی</UiButton>
    </div>

    <UiLoadingState v-if="status === 'pending'" />
    <UiErrorState v-else-if="status === 'error'" @retry="refresh()" />
    <UiCard v-else-if="!data?.length">
      <UiEmptyState icon="pin" title="هنوز نشانی ثبت نکرده‌اید" description="برای ارسال سفارش‌ها، نشانی خود را اضافه کنید.">
        <UiButton @click="openCreate">افزودن نشانی</UiButton>
      </UiEmptyState>
    </UiCard>

    <ul v-else class="grid gap-4 lg:grid-cols-2">
      <li v-for="a in data" :key="a.id">
        <UiCard class="flex h-full flex-col gap-3">
          <div class="flex items-center gap-2">
            <h2 class="text-base">{{ a.title }}</h2>
            <UiBadge v-if="a.isDefault" tone="primary">پیش‌فرض</UiBadge>
          </div>
          <p class="text-sm leading-7 text-muted">{{ a.province }}، {{ a.city }}، {{ a.addressLine }}</p>
          <dl class="grid grid-cols-2 gap-2 text-sm">
            <div><dt class="text-xs text-muted">گیرنده</dt><dd>{{ a.recipientName }}</dd></div>
            <div><dt class="text-xs text-muted">موبایل</dt><dd dir="ltr" class="text-end">{{ a.recipientPhone }}</dd></div>
            <div><dt class="text-xs text-muted">کد پستی</dt><dd dir="ltr" class="text-end">{{ a.postalCode }}</dd></div>
          </dl>
          <div class="mt-auto flex gap-2 pt-2">
            <UiButton size="sm" variant="secondary" @click="openEdit(a)">ویرایش</UiButton>
            <UiButton size="sm" variant="ghost" class="text-danger" @click="deleting = a">حذف</UiButton>
          </div>
        </UiCard>
      </li>
    </ul>

    <UiModal v-model:open="formOpen" :title="editing ? 'ویرایش نشانی' : 'نشانی جدید'">
      <AccountAddressForm v-if="formOpen" :address="editing" @saved="onSaved" @cancel="formOpen = false" />
    </UiModal>

    <UiModal v-model:open="deleteOpen" title="حذف نشانی">
      <p class="text-sm text-muted">نشانی «{{ deleting?.title }}» حذف شود؟</p>
      <template #footer>
        <UiButton variant="ghost" @click="deleting = null">انصراف</UiButton>
        <UiButton variant="danger" :loading="deleteLoading" @click="confirmDelete">حذف</UiButton>
      </template>
    </UiModal>
  </div>
</template>
