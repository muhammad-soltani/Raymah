<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { AdminCategory, AdminProductRow } from '#shared/types/catalog'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'محصولات', robots: 'noindex' })

const toast = useToast()
const page = ref(1)
const q = ref('')
const status = ref<'' | 'draft' | 'published' | 'archived'>('')
const categoryId = ref<number | ''>('')
watch([q, status, categoryId], () => (page.value = 1))

const { data, status: loadStatus, refresh } = await useFetch<ApiSuccess<AdminProductRow[], PaginationMeta>>('/api/v1/admin/products', {
  query: computed(() => ({ page: page.value, q: q.value || undefined, status: status.value || undefined, categoryId: categoryId.value || undefined })),
})
const { data: categories } = await useFetch<ApiSuccess<AdminCategory[]>>('/api/v1/admin/categories')

const statusLabels = { draft: 'پیش‌نویس', published: 'منتشر شده', archived: 'بایگانی' } as const
const statusTones = { draft: 'warning', published: 'success', archived: 'neutral' } as const
const statusOptions = [{ value: '', label: 'همه وضعیت‌ها' }, ...Object.entries(statusLabels).map(([value, label]) => ({ value, label }))]
const categoryOptions = computed(() => [{ value: '', label: 'همه دسته‌ها' }, ...(categories.value?.data ?? []).map(c => ({ value: c.id, label: c.name }))])

const columns = [
  { key: 'name', label: 'محصول' },
  { key: 'status', label: 'وضعیت' },
  { key: 'price', label: 'قیمت' },
  { key: 'totalStock', label: 'موجودی' },
  { key: 'actions', label: '', class: 'w-1 whitespace-nowrap' },
]

async function toggleStatus(row: AdminProductRow) {
  const next = row.status === 'published' ? 'draft' : 'published'
  try {
    await $fetch(`/api/v1/admin/products/${row.id}/status`, { method: 'PATCH', body: { status: next } })
    toast.success(next === 'published' ? 'محصول منتشر شد.' : 'محصول از فروشگاه خارج شد.')
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  }
}

const deleting = ref<AdminProductRow | null>(null)
const deleteOpen = computed({ get: () => !!deleting.value, set: v => { if (!v) deleting.value = null } })
const deleteBusy = ref(false)
async function confirmDelete() {
  if (!deleting.value) return
  deleteBusy.value = true
  try {
    await $fetch(`/api/v1/admin/products/${deleting.value.id}`, { method: 'DELETE' })
    toast.success('محصول حذف شد.')
    deleting.value = null
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  } finally {
    deleteBusy.value = false
  }
}
</script>

<template>
  <div>
    <AdminPageHeader title="محصولات" :description="data?.meta ? `${formatNumber(data.meta.total)} محصول` : undefined">
      <UiButton to="/admin/products/new">افزودن محصول</UiButton>
    </AdminPageHeader>

    <div class="mb-4 grid gap-3 sm:grid-cols-[1fr_12rem_12rem]">
      <UiInput v-model.lazy="q" type="search" placeholder="جستجوی نام، SKU یا برچسب…" aria-label="جستجوی محصولات" />
      <UiSelect v-model="status" :options="statusOptions" aria-label="فیلتر وضعیت" />
      <UiSelect v-model="categoryId" :options="categoryOptions" aria-label="فیلتر دسته" />
    </div>

    <UiErrorState v-if="loadStatus === 'error'" @retry="refresh()" />
    <UiCard v-else-if="data && !data.data.length">
      <UiEmptyState title="محصولی پیدا نشد" :description="q || status || categoryId ? 'فیلترها را تغییر دهید.' : 'اولین محصول فروشگاه را اضافه کنید.'">
        <UiButton to="/admin/products/new">افزودن محصول</UiButton>
      </UiEmptyState>
    </UiCard>
    <UiDataTable v-else-if="data" :columns="columns" :rows="data.data" caption="فهرست محصولات">
      <template #cell-name="{ row }">
        <div class="flex items-center gap-3">
          <div class="size-12 shrink-0 overflow-hidden rounded-md bg-surface-muted">
            <CatalogMediaImage v-if="row.image" :media="row.image" size="thumb" sizes="48px" alt="" class="size-full object-cover" />
          </div>
          <div class="min-w-0">
            <NuxtLink :to="`/admin/products/${row.id}`" class="font-medium hover:text-primary">{{ row.name }}</NuxtLink>
            <p class="text-xs text-muted">
              {{ row.categoryName ?? 'بدون دسته' }}
              <template v-if="row.variantCount > 1"> · {{ formatNumber(row.variantCount) }} تنوع</template>
            </p>
          </div>
        </div>
      </template>
      <template #cell-status="{ row }">
        <UiBadge :tone="statusTones[row.status]">{{ statusLabels[row.status] }}</UiBadge>
      </template>
      <template #cell-price="{ row }">{{ formatPrice(row.price) }}</template>
      <template #cell-totalStock="{ row }">
        <span :class="row.totalStock === 0 ? 'text-danger' : row.totalStock <= 3 ? 'text-warning' : ''">{{ formatNumber(row.totalStock) }}</span>
      </template>
      <template #cell-actions="{ row }">
        <div class="flex gap-1">
          <UiButton size="sm" variant="ghost" @click="toggleStatus(row)">{{ row.status === 'published' ? 'عدم انتشار' : 'انتشار' }}</UiButton>
          <UiButton size="sm" variant="secondary" :to="`/admin/products/${row.id}`">ویرایش</UiButton>
          <UiButton size="sm" variant="ghost" class="text-danger" :aria-label="`حذف ${row.name}`" @click="deleting = row">حذف</UiButton>
        </div>
      </template>
    </UiDataTable>

    <UiPagination v-if="data?.meta" class="mt-6" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="p => (page = p)" />

    <UiModal v-model:open="deleteOpen" title="حذف محصول">
      <p class="text-sm text-muted">«{{ deleting?.name }}» برای همیشه حذف شود؟ برای پنهان کردن موقت، به‌جای حذف آن را از انتشار خارج کنید.</p>
      <template #footer>
        <UiButton variant="ghost" @click="deleting = null">انصراف</UiButton>
        <UiButton variant="danger" :loading="deleteBusy" @click="confirmDelete">حذف</UiButton>
      </template>
    </UiModal>
  </div>
</template>
