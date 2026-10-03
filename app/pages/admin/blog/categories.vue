<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { BlogCategory } from '#shared/types/content'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'دسته‌های وبلاگ', robots: 'noindex' })

const toast = useToast()
const { data, status, refresh } = await useFetch<ApiSuccess<BlogCategory[]>>('/api/v1/admin/blog/categories', { key: 'admin-blog-categories' })

const formOpen = ref(false)
const editing = ref<BlogCategory | null>(null)
const form = reactive({ name: '', slug: '', description: '' })
const fields = ref<Record<string, string>>({})
const saving = ref(false)

function openForm(c: BlogCategory | null) {
  editing.value = c
  Object.assign(form, { name: c?.name ?? '', slug: c?.slug ?? '', description: c?.description ?? '' })
  fields.value = {}
  formOpen.value = true
}

async function save() {
  saving.value = true
  fields.value = {}
  const body = { name: form.name, slug: form.slug || undefined, description: form.description }
  try {
    if (editing.value) await $fetch(`/api/v1/admin/blog/categories/${editing.value.id}`, { method: 'PUT', body })
    else await $fetch('/api/v1/admin/blog/categories', { method: 'POST', body })
    toast.success('دسته ذخیره شد.')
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

async function remove(c: BlogCategory) {
  if (!confirm(`دسته «${c.name}» حذف شود؟ مطالب آن بدون دسته می‌شوند.`)) return
  try {
    await $fetch(`/api/v1/admin/blog/categories/${c.id}`, { method: 'DELETE' })
    toast.success('دسته حذف شد.')
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  }
}
</script>

<template>
  <div>
    <AdminPageHeader title="دسته‌های وبلاگ" back="/admin/blog">
      <UiButton @click="openForm(null)">افزودن دسته</UiButton>
    </AdminPageHeader>
    <UiLoadingState v-if="status === 'pending' && !data" />
    <UiCard v-else-if="!data?.data.length">
      <UiEmptyState title="هنوز دسته‌ای ساخته نشده" description="مثلاً: آموزش، داستان محصولات، اخبار">
        <UiButton @click="openForm(null)">افزودن دسته</UiButton>
      </UiEmptyState>
    </UiCard>
    <UiCard v-else :padded="false">
      <ul class="divide-y divide-border">
        <li v-for="c in data.data" :key="c.id" class="flex items-center gap-3 px-4 py-3">
          <div class="min-w-0 flex-1">
            <p class="font-medium">{{ c.name }}</p>
            <p class="text-xs text-muted">{{ formatNumber(c.postCount) }} مطلب منتشرشده · /blog/category/{{ c.slug }}</p>
          </div>
          <UiButton size="sm" variant="secondary" @click="openForm(c)">ویرایش</UiButton>
          <UiButton size="sm" variant="ghost" class="text-danger" @click="remove(c)">حذف</UiButton>
        </li>
      </ul>
    </UiCard>

    <UiModal v-model:open="formOpen" :title="editing ? 'ویرایش دسته' : 'دسته جدید'">
      <form class="flex flex-col gap-4" novalidate @submit.prevent="save">
        <UiInput v-model="form.name" label="نام" required :error="fields.name" />
        <UiInput v-model="form.slug" label="نامک" hint="خالی = از روی نام" :error="fields.slug" />
        <UiTextarea v-model="form.description" label="توضیحات" rows="3" />
        <div class="flex justify-end gap-2">
          <UiButton variant="ghost" @click="formOpen = false">انصراف</UiButton>
          <UiButton type="submit" :loading="saving">ذخیره</UiButton>
        </div>
      </form>
    </UiModal>
  </div>
</template>
