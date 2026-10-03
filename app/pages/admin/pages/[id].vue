<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AdminPage } from '#shared/types/content'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const route = useRoute()
const toast = useToast()
const isNew = route.params.id === 'new'

const { data, error } = await useFetch<ApiSuccess<AdminPage>>(() => `/api/v1/admin/pages/${route.params.id}`, { immediate: !isNew })
if (!isNew && (error.value || !data.value)) throw createError({ statusCode: 404, fatal: true })
const page = computed(() => data.value?.data ?? null)
const isSystem = computed(() => page.value?.slug === 'about')
useSeoMeta({ title: () => (isNew ? 'صفحه جدید' : `ویرایش ${page.value?.title}`), robots: 'noindex' })

const form = reactive({
  title: page.value?.title ?? '',
  slug: page.value?.slug ?? '',
  content: page.value?.content ?? '',
  isPublished: page.value?.isPublished ?? true,
  seoTitle: page.value?.seoTitle ?? '',
  seoDescription: page.value?.seoDescription ?? '',
})
const fields = ref<Record<string, string>>({})
const saving = ref(false)

async function save() {
  saving.value = true
  fields.value = {}
  const body = { ...form, slug: form.slug || undefined }
  try {
    const res = isNew
      ? await $fetch<ApiSuccess<AdminPage>>('/api/v1/admin/pages', { method: 'POST', body })
      : await $fetch<ApiSuccess<AdminPage>>(`/api/v1/admin/pages/${route.params.id}`, { method: 'PUT', body })
    toast.success('صفحه ذخیره شد.')
    if (isNew) await navigateTo(`/admin/pages/${res.data.id}`, { replace: true })
    else data.value = res
  } catch (e) {
    const parsed = parseApiError(e)
    fields.value = parsed.fields
    toast.error(parsed.message)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <AdminPageHeader :title="isNew ? 'صفحه جدید' : page!.title" back="/admin/pages" />
    <form class="grid gap-6 xl:grid-cols-[1fr_20rem]" novalidate @submit.prevent="save">
      <UiCard class="flex min-w-0 flex-col gap-4">
        <UiInput v-model="form.title" label="عنوان" required :error="fields.title" />
        <AdminMarkdownEditor v-model="form.content" label="متن صفحه" :error="fields.content" />
      </UiCard>
      <aside>
        <UiCard class="flex flex-col gap-4 xl:sticky xl:top-8">
          <UiInput v-model="form.slug" label="نامک (آدرس)" :disabled="isSystem" :hint="isSystem ? 'آدرس این صفحه ثابت است: /about' : 'آدرس: /pages/نامک'" :error="fields.slug" />
          <label v-if="!isSystem" class="flex items-center gap-2 text-sm">
            <input v-model="form.isPublished" type="checkbox" class="size-4 accent-(--primary)">
            منتشر شده
          </label>
          <UiInput v-model="form.seoTitle" label="عنوان سئو" maxlength="70" />
          <UiTextarea v-model="form.seoDescription" label="توضیحات متا" maxlength="170" rows="3" />
          <UiButton type="submit" block :loading="saving">ذخیره</UiButton>
        </UiCard>
      </aside>
    </form>
  </div>
</template>
