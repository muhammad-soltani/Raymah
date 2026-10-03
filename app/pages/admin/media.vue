<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { AdminMedia } from '#shared/types/catalog'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'رسانه', robots: 'noindex' })

const toast = useToast()
const page = ref(1)
const q = ref('')
watch(q, () => (page.value = 1))
const { data, status, refresh } = await useFetch<ApiSuccess<AdminMedia[], PaginationMeta>>('/api/v1/admin/media', {
  query: computed(() => ({ page: page.value, perPage: 40, q: q.value || undefined })),
})

const selected = ref<AdminMedia | null>(null)
const detailOpen = computed({ get: () => !!selected.value, set: v => { if (!v) selected.value = null } })
const alt = ref('')
watch(selected, m => (alt.value = m?.alt ?? ''))
const busy = ref(false)

async function saveAlt() {
  if (!selected.value) return
  busy.value = true
  try {
    await $fetch(`/api/v1/admin/media/${selected.value.id}`, { method: 'PATCH', body: { alt: alt.value } })
    toast.success('متن جایگزین ذخیره شد.')
    selected.value = null
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  } finally {
    busy.value = false
  }
}

async function remove() {
  if (!selected.value || !confirm('این تصویر برای همیشه حذف شود؟')) return
  busy.value = true
  try {
    await $fetch(`/api/v1/admin/media/${selected.value.id}`, { method: 'DELETE' })
    toast.success('تصویر حذف شد.')
    selected.value = null
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  } finally {
    busy.value = false
  }
}

const kb = (bytes: number) => `${formatNumber(Math.round(bytes / 1024))} کیلوبایت`
</script>

<template>
  <div>
    <AdminPageHeader title="رسانه" :description="data?.meta ? `${formatNumber(data.meta.total)} تصویر` : undefined" />

    <div class="mb-6 flex flex-col gap-4">
      <AdminMediaUploader @uploaded="() => { page = 1; refresh() }" />
      <UiInput v-model.lazy="q" type="search" placeholder="جستجو بر اساس نام فایل یا متن جایگزین" aria-label="جستجو در تصاویر" class="max-w-md" />
    </div>

    <UiLoadingState v-if="status === 'pending' && !data" />
    <UiErrorState v-else-if="status === 'error'" @retry="refresh()" />
    <UiCard v-else-if="!data?.data.length">
      <UiEmptyState title="تصویری پیدا نشد" description="تصاویر محصولات و دسته‌ها را اینجا بارگذاری کنید." />
    </UiCard>
    <ul v-else class="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
      <li v-for="m in data.data" :key="m.id">
        <button type="button" class="group relative block aspect-square w-full overflow-hidden rounded-md border border-border bg-surface-muted" :aria-label="m.alt || m.originalName" @click="selected = m">
          <CatalogMediaImage :media="m" size="thumb" sizes="150px" alt="" class="size-full object-cover transition-transform group-hover:scale-105" />
          <UiBadge v-if="!m.alt" tone="warning" class="absolute start-1 top-1">بدون alt</UiBadge>
        </button>
      </li>
    </ul>
    <UiPagination v-if="data?.meta" class="mt-6" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="p => (page = p)" />

    <UiModal v-model:open="detailOpen" title="جزئیات تصویر">
      <div v-if="selected" class="flex flex-col gap-4">
        <CatalogMediaImage :media="selected" size="card" sizes="500px" alt="" class="max-h-80 w-full rounded-md bg-surface-muted object-contain" />
        <dl class="grid grid-cols-2 gap-2 text-sm">
          <dt class="text-muted">نام فایل</dt><dd class="truncate" dir="ltr">{{ selected.originalName }}</dd>
          <dt class="text-muted">ابعاد</dt><dd dir="ltr" class="text-end">{{ selected.width }} × {{ selected.height }}</dd>
          <dt class="text-muted">حجم اصلی</dt><dd>{{ kb(selected.bytes) }}</dd>
          <dt class="text-muted">استفاده در</dt><dd>{{ formatNumber(selected.usageCount) }} محصول</dd>
        </dl>
        <UiInput v-model="alt" label="متن جایگزین (alt)" hint="توضیح کوتاه تصویر برای موتورهای جستجو و کاربران نابینا" />
      </div>
      <template #footer>
        <UiButton variant="ghost" class="me-auto text-danger" :disabled="busy || (selected?.usageCount ?? 0) > 0" @click="remove">حذف</UiButton>
        <UiButton :loading="busy" @click="saveAlt">ذخیره</UiButton>
      </template>
    </UiModal>
  </div>
</template>
