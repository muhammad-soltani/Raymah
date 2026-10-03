<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AdminCategory, MediaAsset } from '#shared/types/catalog'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'دسته‌بندی‌ها', robots: 'noindex' })

const toast = useToast()
const { data, status, refresh } = await useFetch<ApiSuccess<AdminCategory[]>>('/api/v1/admin/categories', { key: 'admin-categories' })
const list = computed(() => data.value?.data ?? [])

/** Depth-first order so children appear under their parent. */
const ordered = computed(() => {
  const result: (AdminCategory & { depth: number })[] = []
  const walk = (parentId: number | null, depth: number) => list.value.filter(c => c.parentId === parentId).forEach((c) => {
    result.push({ ...c, depth })
    walk(c.id, depth + 1)
  })
  walk(null, 0)
  return result
})

// ---------- form ----------
const formOpen = ref(false)
const editing = ref<AdminCategory | null>(null)
const form = reactive({ name: '', slug: '', parentId: '' as number | '', description: '', isPublished: true, seoTitle: '', seoDescription: '', image: null as MediaAsset | null })
const fields = ref<Record<string, string>>({})
const saving = ref(false)
const pickerOpen = ref(false)

function openForm(category: AdminCategory | null) {
  editing.value = category
  Object.assign(form, {
    name: category?.name ?? '',
    slug: category?.slug ?? '',
    parentId: category?.parentId ?? '',
    description: category?.description ?? '',
    isPublished: category?.isPublished ?? true,
    seoTitle: category?.seoTitle ?? '',
    seoDescription: category?.seoDescription ?? '',
    image: category?.image ?? null,
  })
  fields.value = {}
  formOpen.value = true
}

const parentOptions = computed(() => [
  { value: '', label: 'بدون والد (دسته اصلی)' },
  ...ordered.value.filter(c => c.id !== editing.value?.id).map(c => ({ value: c.id, label: `${'— '.repeat(c.depth)}${c.name}` })),
])

async function save() {
  saving.value = true
  fields.value = {}
  const body = {
    name: form.name,
    slug: form.slug || undefined,
    parentId: form.parentId || null,
    description: form.description,
    isPublished: form.isPublished,
    seoTitle: form.seoTitle,
    seoDescription: form.seoDescription,
    imageId: form.image?.id ?? null,
  }
  try {
    if (editing.value) await $fetch(`/api/v1/admin/categories/${editing.value.id}`, { method: 'PUT', body })
    else await $fetch('/api/v1/admin/categories', { method: 'POST', body })
    toast.success('دسته‌بندی ذخیره شد.')
    formOpen.value = false
    await refresh()
  } catch (error) {
    const parsed = parseApiError(error)
    fields.value = parsed.fields
    if (!Object.keys(parsed.fields).length) toast.error(parsed.message)
  } finally {
    saving.value = false
  }
}

// ---------- reorder among siblings ----------
async function move(category: AdminCategory, delta: number) {
  const siblings = list.value.filter(c => c.parentId === category.parentId)
  const index = siblings.findIndex(c => c.id === category.id)
  const target = index + delta
  if (target < 0 || target >= siblings.length) return
  const ids = siblings.map(c => c.id)
  ;[ids[index], ids[target]] = [ids[target]!, ids[index]!]
  try {
    await $fetch('/api/v1/admin/categories/reorder', { method: 'POST', body: { ids } })
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  }
}

// ---------- delete ----------
const deleting = ref<AdminCategory | null>(null)
const deleteOpen = computed({ get: () => !!deleting.value, set: v => { if (!v) deleting.value = null } })
async function confirmDelete() {
  if (!deleting.value) return
  try {
    await $fetch(`/api/v1/admin/categories/${deleting.value.id}`, { method: 'DELETE' })
    toast.success('دسته‌بندی حذف شد.')
    deleting.value = null
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
    deleting.value = null
  }
}
</script>

<template>
  <div>
    <AdminPageHeader title="دسته‌بندی‌ها" description="ترتیب دسته‌ها در منو و صفحه اصلی همین ترتیب است.">
      <UiButton @click="openForm(null)">افزودن دسته</UiButton>
    </AdminPageHeader>

    <UiLoadingState v-if="status === 'pending' && !data" />
    <UiErrorState v-else-if="status === 'error'" @retry="refresh()" />
    <UiCard v-else-if="!ordered.length">
      <UiEmptyState title="هنوز دسته‌ای ساخته نشده" description="مثلاً: کیف، کوله‌پشتی، جعبه، اکسسوری">
        <UiButton @click="openForm(null)">افزودن دسته</UiButton>
      </UiEmptyState>
    </UiCard>
    <UiCard v-else :padded="false">
      <ul class="divide-y divide-border">
        <li v-for="c in ordered" :key="c.id" class="flex items-center gap-3 px-4 py-3">
          <span :style="{ width: `${c.depth * 1.5}rem` }" class="shrink-0" aria-hidden="true" />
          <div class="size-10 shrink-0 overflow-hidden rounded-md bg-surface-muted">
            <CatalogMediaImage v-if="c.image" :media="c.image" size="thumb" sizes="40px" alt="" class="size-full object-cover" />
          </div>
          <div class="min-w-0 flex-1">
            <p class="font-medium">{{ c.name }}</p>
            <p class="text-xs text-muted">{{ formatNumber(c.productCount) }} محصول · /{{ c.slug }}</p>
          </div>
          <UiBadge v-if="!c.isPublished" tone="warning">پنهان</UiBadge>
          <div class="flex shrink-0 gap-1">
            <UiButton size="sm" variant="ghost" aria-label="انتقال به بالا" @click="move(c, -1)">▲</UiButton>
            <UiButton size="sm" variant="ghost" aria-label="انتقال به پایین" @click="move(c, 1)">▼</UiButton>
            <UiButton size="sm" variant="secondary" @click="openForm(c)">ویرایش</UiButton>
            <UiButton size="sm" variant="ghost" class="text-danger" @click="deleting = c">حذف</UiButton>
          </div>
        </li>
      </ul>
    </UiCard>

    <UiModal v-model:open="formOpen" :title="editing ? 'ویرایش دسته‌بندی' : 'دسته‌بندی جدید'">
      <form class="flex flex-col gap-4" novalidate @submit.prevent="save">
        <UiInput v-model="form.name" label="نام" required :error="fields.name" />
        <UiInput v-model="form.slug" label="نامک (آدرس)" hint="خالی = از روی نام ساخته می‌شود" :error="fields.slug" />
        <UiSelect v-model="form.parentId" label="دسته والد" :options="parentOptions" :error="fields.parentId" />
        <UiTextarea v-model="form.description" label="توضیحات" rows="3" />
        <div class="flex items-center gap-3">
          <div class="size-16 shrink-0 overflow-hidden rounded-md bg-surface-muted">
            <CatalogMediaImage v-if="form.image" :media="form.image" size="thumb" sizes="64px" alt="" class="size-full object-cover" />
          </div>
          <UiButton size="sm" variant="secondary" @click="pickerOpen = true">{{ form.image ? 'تغییر تصویر' : 'انتخاب تصویر' }}</UiButton>
          <UiButton v-if="form.image" size="sm" variant="ghost" class="text-danger" @click="form.image = null">حذف تصویر</UiButton>
        </div>
        <label class="flex items-center gap-2 text-sm">
          <input v-model="form.isPublished" type="checkbox" class="size-4 accent-(--primary)">
          در فروشگاه نمایش داده شود
        </label>
        <details class="rounded-md border border-border p-3">
          <summary class="cursor-pointer text-sm font-medium">سئو</summary>
          <div class="mt-3 flex flex-col gap-3">
            <UiInput v-model="form.seoTitle" label="عنوان سئو" maxlength="70" />
            <UiTextarea v-model="form.seoDescription" label="توضیحات متا" maxlength="170" rows="2" />
          </div>
        </details>
        <div class="flex justify-end gap-2">
          <UiButton variant="ghost" @click="formOpen = false">انصراف</UiButton>
          <UiButton type="submit" :loading="saving">ذخیره</UiButton>
        </div>
      </form>
    </UiModal>

    <AdminMediaPicker v-model:open="pickerOpen" title="تصویر دسته‌بندی" @select="m => (form.image = m[0] ?? null)" />

    <UiModal v-model:open="deleteOpen" title="حذف دسته‌بندی">
      <p class="text-sm text-muted">«{{ deleting?.name }}» حذف شود؟ محصولات این دسته بدون دسته می‌شوند.</p>
      <template #footer>
        <UiButton variant="ghost" @click="deleting = null">انصراف</UiButton>
        <UiButton variant="danger" @click="confirmDelete">حذف</UiButton>
      </template>
    </UiModal>
  </div>
</template>
