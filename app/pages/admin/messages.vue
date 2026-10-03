<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { ContactMessage } from '#shared/types/content'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'پیام‌ها', robots: 'noindex' })

const toast = useToast()
const badges = useAdminBadges()
const status = ref<'' | 'new' | 'read' | 'archived'>('')
const page = ref(1)
watch(status, () => (page.value = 1))

const { data, status: loadStatus, refresh } = await useFetch<ApiSuccess<ContactMessage[], PaginationMeta>>('/api/v1/admin/messages', {
  query: computed(() => ({ status: status.value || undefined, page: page.value })),
})

const tabs = [
  { value: '', label: 'همه' },
  { value: 'new', label: 'جدید' },
  { value: 'read', label: 'خوانده‌شده' },
  { value: 'archived', label: 'بایگانی' },
] as const

const open = ref<ContactMessage | null>(null)
const detailOpen = computed({ get: () => !!open.value, set: v => { if (!v) open.value = null } })

async function setStatus(m: ContactMessage, next: ContactMessage['status']) {
  try {
    await $fetch(`/api/v1/admin/messages/${m.id}`, { method: 'PATCH', body: { status: next } })
    m.status = next
    await Promise.all([refresh(), badges.refresh()])
  } catch (error) {
    toast.error(parseApiError(error).message)
  }
}

async function view(m: ContactMessage) {
  open.value = m
  if (m.status === 'new') await setStatus(m, 'read')
}

async function remove(m: ContactMessage) {
  if (!confirm('این پیام برای همیشه حذف شود؟')) return
  try {
    await $fetch(`/api/v1/admin/messages/${m.id}`, { method: 'DELETE' })
    open.value = null
    toast.success('پیام حذف شد.')
    await Promise.all([refresh(), badges.refresh()])
  } catch (error) {
    toast.error(parseApiError(error).message)
  }
}
</script>

<template>
  <div>
    <AdminPageHeader title="پیام‌ها" description="پیام‌های فرم تماس با ما" />
    <div role="tablist" class="mb-6 flex flex-wrap gap-2">
      <button
        v-for="t in tabs"
        :key="t.value"
        type="button"
        role="tab"
        :aria-selected="status === t.value"
        class="rounded-full border px-4 py-1.5 text-sm"
        :class="status === t.value ? 'border-primary bg-accent text-accent-fg' : 'border-border text-muted hover:text-text'"
        @click="status = t.value"
      >
        {{ t.label }}
      </button>
    </div>

    <UiErrorState v-if="loadStatus === 'error'" @retry="refresh()" />
    <UiCard v-else-if="data && !data.data.length">
      <UiEmptyState icon="mail" title="پیامی نیست" />
    </UiCard>
    <UiCard v-else-if="data" :padded="false">
      <ul class="divide-y divide-border">
        <li v-for="m in data.data" :key="m.id">
          <button type="button" class="flex w-full items-start gap-3 px-4 py-3 text-start hover:bg-surface-muted/50" @click="view(m)">
            <span class="mt-2 size-2 shrink-0 rounded-full" :class="m.status === 'new' ? 'bg-primary' : 'bg-transparent'" :aria-label="m.status === 'new' ? 'جدید' : undefined" />
            <span class="min-w-0 flex-1">
              <span class="flex flex-wrap items-center gap-2">
                <span :class="m.status === 'new' ? 'font-bold' : 'font-medium'">{{ m.name }}</span>
                <span v-if="m.subject" class="text-sm text-muted">— {{ m.subject }}</span>
              </span>
              <span class="mt-1 line-clamp-1 block text-sm text-muted">{{ m.message }}</span>
            </span>
            <span class="shrink-0 text-xs text-muted">{{ formatDate(m.createdAt) }}</span>
          </button>
        </li>
      </ul>
    </UiCard>
    <UiPagination v-if="data?.meta" class="mt-6" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="p => (page = p)" />

    <UiModal v-model:open="detailOpen" :title="open?.subject || `پیام ${open?.name ?? ''}`">
      <div v-if="open" class="flex flex-col gap-4">
        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt class="text-muted">از</dt><dd>{{ open.name }}</dd>
          <template v-if="open.phone"><dt class="text-muted">موبایل</dt><dd><a :href="`tel:${open.phone}`" dir="ltr" class="text-primary">{{ open.phone }}</a></dd></template>
          <template v-if="open.email"><dt class="text-muted">ایمیل</dt><dd><a :href="`mailto:${open.email}`" dir="ltr" class="text-primary">{{ open.email }}</a></dd></template>
          <dt class="text-muted">تاریخ</dt><dd>{{ formatDate(open.createdAt) }}</dd>
        </dl>
        <p class="whitespace-pre-line rounded-md bg-surface-muted p-4 text-sm leading-7">{{ open.message }}</p>
      </div>
      <template #footer>
        <UiButton variant="ghost" class="me-auto text-danger" @click="open && remove(open)">حذف</UiButton>
        <UiButton v-if="open?.status !== 'archived'" variant="secondary" @click="open && setStatus(open, 'archived').then(() => (open = null))">بایگانی</UiButton>
        <UiButton v-else variant="secondary" @click="open && setStatus(open, 'read')">بازگردانی</UiButton>
      </template>
    </UiModal>
  </div>
</template>
