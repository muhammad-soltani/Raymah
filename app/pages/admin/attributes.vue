<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AdminAttribute } from '#shared/types/catalog'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'ویژگی‌ها', robots: 'noindex' })

const toast = useToast()
const { data, status, refresh } = await useFetch<ApiSuccess<AdminAttribute[]>>('/api/v1/admin/attributes', { key: 'admin-attributes' })

const formOpen = ref(false)
const editing = ref<AdminAttribute | null>(null)
const form = reactive({
  name: '',
  isFilterable: true,
  values: [] as { id?: number, value: string, colorHex: string }[],
})
const formError = ref('')
const saving = ref(false)

function openForm(attr: AdminAttribute | null) {
  editing.value = attr
  form.name = attr?.name ?? ''
  form.isFilterable = attr?.isFilterable ?? true
  form.values = attr?.values.map(v => ({ id: v.id, value: v.value, colorHex: v.colorHex ?? '' })) ?? [{ value: '', colorHex: '' }]
  formError.value = ''
  formOpen.value = true
}

async function save() {
  saving.value = true
  formError.value = ''
  const body = {
    name: form.name,
    slug: editing.value?.slug,
    isFilterable: form.isFilterable,
    values: form.values.filter(v => v.value.trim()).map(v => ({ id: v.id, value: v.value, colorHex: v.colorHex || null })),
  }
  try {
    if (editing.value) await $fetch(`/api/v1/admin/attributes/${editing.value.id}`, { method: 'PUT', body })
    else await $fetch('/api/v1/admin/attributes', { method: 'POST', body })
    toast.success('ویژگی ذخیره شد.')
    formOpen.value = false
    await refresh()
  } catch (error) {
    const parsed = parseApiError(error)
    formError.value = Object.values(parsed.fields)[0] ?? parsed.message
  } finally {
    saving.value = false
  }
}

async function remove(attr: AdminAttribute) {
  if (!confirm(`ویژگی «${attr.name}» حذف شود؟`)) return
  try {
    await $fetch(`/api/v1/admin/attributes/${attr.id}`, { method: 'DELETE' })
    toast.success('ویژگی حذف شد.')
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  }
}
</script>

<template>
  <div>
    <AdminPageHeader title="ویژگی‌ها" description="ویژگی‌هایی مثل رنگ، اندازه یا جنس، برای ساخت تنوع محصول و فیلتر فروشگاه.">
      <UiButton @click="openForm(null)">افزودن ویژگی</UiButton>
    </AdminPageHeader>

    <UiLoadingState v-if="status === 'pending' && !data" />
    <UiErrorState v-else-if="status === 'error'" @retry="refresh()" />
    <UiCard v-else-if="!data?.data.length">
      <UiEmptyState title="هنوز ویژگی‌ای تعریف نشده" description="مثلاً «رنگ» با مقدارهای قرمز، آبی، کرم.">
        <UiButton @click="openForm(null)">افزودن ویژگی</UiButton>
      </UiEmptyState>
    </UiCard>
    <ul v-else class="grid gap-4 md:grid-cols-2">
      <li v-for="attr in data.data" :key="attr.id">
        <UiCard class="flex h-full flex-col gap-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-base">{{ attr.name }}</h2>
            <UiBadge v-if="!attr.isFilterable">بدون فیلتر</UiBadge>
          </div>
          <ul class="flex flex-wrap gap-2">
            <li v-for="v in attr.values" :key="v.id" class="flex items-center gap-1.5 rounded-full bg-surface-muted px-3 py-1 text-sm">
              <span v-if="v.colorHex" class="size-3 rounded-full border border-border" :style="{ background: v.colorHex }" aria-hidden="true" />
              {{ v.value }}
            </li>
          </ul>
          <div class="mt-auto flex gap-2 pt-2">
            <UiButton size="sm" variant="secondary" @click="openForm(attr)">ویرایش</UiButton>
            <UiButton size="sm" variant="ghost" class="text-danger" @click="remove(attr)">حذف</UiButton>
          </div>
        </UiCard>
      </li>
    </ul>

    <UiModal v-model:open="formOpen" :title="editing ? 'ویرایش ویژگی' : 'ویژگی جدید'">
      <form class="flex flex-col gap-4" novalidate @submit.prevent="save">
        <UiAlert v-if="formError" tone="danger">{{ formError }}</UiAlert>
        <UiInput v-model="form.name" label="نام ویژگی" placeholder="مثلاً رنگ" required />
        <label class="flex items-center gap-2 text-sm">
          <input v-model="form.isFilterable" type="checkbox" class="size-4 accent-(--primary)">
          در فیلترهای فروشگاه نمایش داده شود
        </label>
        <fieldset class="flex flex-col gap-2">
          <legend class="mb-2 text-sm font-medium">مقدارها</legend>
          <div v-for="(v, i) in form.values" :key="v.id ?? `new-${i}`" class="flex items-center gap-2">
            <div class="flex-1">
              <UiInput v-model="v.value" :aria-label="`مقدار ${i + 1}`" placeholder="مثلاً قرمز" />
            </div>
            <input v-model="v.colorHex" type="color" class="h-11 w-12 cursor-pointer rounded-md border border-border bg-surface" :aria-label="`رنگ مقدار ${i + 1} (اختیاری)`" title="رنگ (اختیاری، برای ویژگی رنگ)">
            <UiButton size="sm" variant="ghost" class="text-danger" aria-label="حذف مقدار" @click="form.values.splice(i, 1)">✕</UiButton>
          </div>
          <UiButton size="sm" variant="secondary" class="self-start" @click="form.values.push({ value: '', colorHex: '' })">افزودن مقدار</UiButton>
          <p class="text-xs text-muted">مقدارهایی که در محصولات استفاده شده‌اند قابل حذف نیستند.</p>
        </fieldset>
        <div class="flex justify-end gap-2">
          <UiButton variant="ghost" @click="formOpen = false">انصراف</UiButton>
          <UiButton type="submit" :loading="saving">ذخیره</UiButton>
        </div>
      </form>
    </UiModal>
  </div>
</template>
