<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AdminPage } from '#shared/types/content'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'صفحات', robots: 'noindex' })

const toast = useToast()
const { data, status, refresh } = await useFetch<ApiSuccess<AdminPage[]>>('/api/v1/admin/pages')
const publicPath = (slug: string) => (slug === 'about' ? '/about' : `/pages/${slug}`)

async function remove(page: AdminPage) {
  if (!confirm(`صفحه «${page.title}» حذف شود؟`)) return
  try {
    await $fetch(`/api/v1/admin/pages/${page.id}`, { method: 'DELETE' })
    toast.success('صفحه حذف شد.')
    await refresh()
  } catch (error) {
    toast.error(parseApiError(error).message)
  }
}
</script>

<template>
  <div>
    <AdminPageHeader title="صفحات" description="صفحه «درباره ما» و صفحه‌های دلخواه مثل قوانین یا راهنمای سفارش.">
      <UiButton to="/admin/pages/new">صفحه جدید</UiButton>
    </AdminPageHeader>
    <UiLoadingState v-if="status === 'pending' && !data" />
    <UiErrorState v-else-if="status === 'error'" @retry="refresh()" />
    <UiCard v-else :padded="false">
      <ul class="divide-y divide-border">
        <li v-for="p in data?.data" :key="p.id" class="flex flex-wrap items-center gap-3 px-4 py-3">
          <div class="min-w-0 flex-1">
            <p class="font-medium">{{ p.title }}</p>
            <p class="text-xs text-muted" dir="ltr">{{ publicPath(p.slug) }}</p>
          </div>
          <UiBadge v-if="!p.content.trim()" tone="warning">بدون متن</UiBadge>
          <UiBadge v-if="!p.isPublished" tone="neutral">پنهان</UiBadge>
          <UiButton size="sm" variant="ghost" :to="publicPath(p.slug)" target="_blank">مشاهده</UiButton>
          <UiButton size="sm" variant="secondary" :to="`/admin/pages/${p.id}`">ویرایش</UiButton>
          <UiButton v-if="p.slug !== 'about'" size="sm" variant="ghost" class="text-danger" @click="remove(p)">حذف</UiButton>
        </li>
      </ul>
    </UiCard>
  </div>
</template>
