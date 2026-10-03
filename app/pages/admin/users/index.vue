<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { AdminRole, AdminUserRow } from '#shared/types/admin'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'کاربران', robots: 'noindex' })

const page = ref(1)
const q = ref('')
const role = ref('')
const status = ref<'' | 'active' | 'blocked'>('')
watch([q, role, status], () => (page.value = 1))

const [{ data, status: loadStatus, refresh }, { data: roles }] = await Promise.all([
  useFetch<ApiSuccess<AdminUserRow[], PaginationMeta>>('/api/v1/admin/users', {
    query: computed(() => ({ page: page.value, q: q.value || undefined, role: role.value || undefined, status: status.value || undefined })),
  }),
  useFetch<ApiSuccess<AdminRole[]>>('/api/v1/admin/roles', { key: 'admin-roles' }),
])

const roleOptions = computed(() => [{ value: '', label: 'همه نقش‌ها' }, ...(roles.value?.data ?? []).map(r => ({ value: r.key, label: r.name }))])
const statusOptions = [{ value: '', label: 'همه' }, { value: 'active', label: 'فعال' }, { value: 'blocked', label: 'مسدود' }]
const columns = [
  { key: 'name', label: 'کاربر' },
  { key: 'roles', label: 'نقش' },
  { key: 'orderCount', label: 'سفارش' },
  { key: 'createdAt', label: 'عضویت' },
]
</script>

<template>
  <div>
    <AdminPageHeader title="کاربران" :description="data?.meta ? `${formatNumber(data.meta.total)} کاربر` : undefined">
      <UiButton variant="secondary" to="/admin/roles">نقش‌ها و دسترسی‌ها</UiButton>
    </AdminPageHeader>

    <div class="mb-4 grid gap-3 sm:grid-cols-[1fr_12rem_10rem]">
      <UiInput v-model.lazy="q" type="search" placeholder="موبایل، نام یا ایمیل…" aria-label="جستجوی کاربران" />
      <UiSelect v-model="role" :options="roleOptions" aria-label="فیلتر نقش" />
      <UiSelect v-model="status" :options="statusOptions" aria-label="فیلتر وضعیت" />
    </div>

    <UiErrorState v-if="loadStatus === 'error'" @retry="refresh()" />
    <UiCard v-else-if="data && !data.data.length">
      <UiEmptyState icon="user" title="کاربری پیدا نشد" />
    </UiCard>
    <UiDataTable v-else-if="data" :columns="columns" :rows="data.data" caption="فهرست کاربران">
      <template #cell-name="{ row }">
        <NuxtLink :to="`/admin/users/${row.id}`" class="font-medium hover:text-primary">{{ row.name || 'بدون نام' }}</NuxtLink>
        <p class="text-xs text-muted" dir="ltr">{{ row.phone }}</p>
      </template>
      <template #cell-roles="{ row }">
        <div class="flex flex-wrap gap-1">
          <UiBadge v-for="r in row.roles.filter(x => x.key !== 'user')" :key="r.id" tone="primary">{{ r.name }}</UiBadge>
          <UiBadge v-if="row.status === 'blocked'" tone="danger">مسدود</UiBadge>
          <span v-if="row.roles.every(x => x.key === 'user') && row.status !== 'blocked'" class="text-xs text-muted">مشتری</span>
        </div>
      </template>
      <template #cell-orderCount="{ row }">{{ formatNumber(row.orderCount) }}</template>
      <template #cell-createdAt="{ row }"><span class="text-muted">{{ formatDate(row.createdAt) }}</span></template>
    </UiDataTable>
    <UiPagination v-if="data?.meta" class="mt-6" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="p => (page = p)" />
  </div>
</template>
