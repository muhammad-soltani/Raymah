<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { AdminBlogPostRow } from '#shared/types/content'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'وبلاگ', robots: 'noindex' })

const toast = useToast()
const page = ref(1)
const q = ref('')
const status = ref<'' | 'draft' | 'published'>('')
watch([q, status], () => (page.value = 1))

const { data, status: loadStatus, refresh } = await useFetch<ApiSuccess<AdminBlogPostRow[], PaginationMeta>>('/api/v1/admin/blog/posts', {
  query: computed(() => ({ page: page.value, q: q.value || undefined, status: status.value || undefined })),
})

const columns = [
  { key: 'title', label: 'عنوان' },
  { key: 'status', label: 'وضعیت' },
  { key: 'publishedAt', label: 'انتشار' },
  { key: 'actions', label: '', class: 'w-1 whitespace-nowrap' },
]
const statusOptions = [{ value: '', label: 'همه' }, { value: 'published', label: 'منتشر شده' }, { value: 'draft', label: 'پیش‌نویس' }]

async function remove(row: AdminBlogPostRow) {
  if (!confirm(`«${row.title}» برای همیشه حذف شود؟`)) return
  try {
    await $fetch(`/api/v1/admin/blog/posts/${row.id}`, { method: 'DELETE' })
    toast.success('مطلب حذف شد.')
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  }
}
</script>

<template>
  <div>
    <AdminPageHeader title="وبلاگ" :description="data?.meta ? `${formatNumber(data.meta.total)} مطلب` : undefined">
      <UiButton variant="secondary" to="/admin/blog/categories">دسته‌های وبلاگ</UiButton>
      <UiButton to="/admin/blog/new">مطلب جدید</UiButton>
    </AdminPageHeader>

    <div class="mb-4 grid gap-3 sm:grid-cols-[1fr_12rem]">
      <UiInput v-model.lazy="q" type="search" placeholder="جستجوی عنوان…" aria-label="جستجوی مطالب" />
      <UiSelect v-model="status" :options="statusOptions" aria-label="فیلتر وضعیت" />
    </div>

    <UiErrorState v-if="loadStatus === 'error'" @retry="refresh()" />
    <UiCard v-else-if="data && !data.data.length">
      <UiEmptyState icon="sparkle" title="هنوز مطلبی ننوشته‌اید" description="آموزش نگهداری، داستان ساخت محصولات یا خبرهای فروشگاه.">
        <UiButton to="/admin/blog/new">نوشتن اولین مطلب</UiButton>
      </UiEmptyState>
    </UiCard>
    <UiDataTable v-else-if="data" :columns="columns" :rows="data.data" caption="مطالب وبلاگ">
      <template #cell-title="{ row }">
        <NuxtLink :to="`/admin/blog/${row.id}`" class="font-medium hover:text-primary">{{ row.title }}</NuxtLink>
        <p class="text-xs text-muted">{{ row.categoryName ?? 'بدون دسته' }}</p>
      </template>
      <template #cell-status="{ row }">
        <UiBadge :tone="row.status === 'published' ? 'success' : 'warning'">{{ row.status === 'published' ? 'منتشر شده' : 'پیش‌نویس' }}</UiBadge>
      </template>
      <template #cell-publishedAt="{ row }"><span class="text-muted">{{ row.publishedAt ? formatDate(row.publishedAt) : '—' }}</span></template>
      <template #cell-actions="{ row }">
        <div class="flex gap-1">
          <UiButton v-if="row.status === 'published'" size="sm" variant="ghost" :to="`/blog/${row.slug}`" target="_blank">مشاهده</UiButton>
          <UiButton size="sm" variant="secondary" :to="`/admin/blog/${row.id}`">ویرایش</UiButton>
          <UiButton size="sm" variant="ghost" class="text-danger" @click="remove(row)">حذف</UiButton>
        </div>
      </template>
    </UiDataTable>
    <UiPagination v-if="data?.meta" class="mt-6" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="p => (page = p)" />
  </div>
</template>
