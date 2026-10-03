<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { MediaAsset } from '#shared/types/catalog'
import type { AdminBlogPost, BlogCategory } from '#shared/types/content'

const props = defineProps<{ post?: AdminBlogPost | null }>()
const emit = defineEmits<{ saved: [post: AdminBlogPost] }>()
const toast = useToast()

const { data: categories } = await useFetch<ApiSuccess<BlogCategory[]>>('/api/v1/admin/blog/categories', { key: 'admin-blog-categories' })
const categoryOptions = computed(() => [{ value: '', label: 'بدون دسته' }, ...(categories.value?.data ?? []).map(c => ({ value: c.id, label: c.name }))])

const p = props.post
const form = reactive({
  title: p?.title ?? '',
  slug: p?.slug ?? '',
  excerpt: p?.excerpt ?? '',
  content: p?.content ?? '',
  cover: (p?.cover ?? null) as MediaAsset | null,
  categoryId: (p?.categoryId ?? '') as number | '',
  tags: p?.tags.join('، ') ?? '',
  status: p?.status ?? 'draft',
  seoTitle: p?.seoTitle ?? '',
  seoDescription: p?.seoDescription ?? '',
})
const coverPicker = ref(false)
const saving = ref(false)
const fields = ref<Record<string, string>>({})
const formError = ref('')

async function save(status?: 'draft' | 'published') {
  if (status) form.status = status
  saving.value = true
  fields.value = {}
  formError.value = ''
  const body = {
    title: form.title,
    slug: form.slug || undefined,
    excerpt: form.excerpt,
    content: form.content,
    coverImageId: form.cover?.id ?? null,
    categoryId: form.categoryId || null,
    tags: form.tags.split(/[,،\n]/).map(t => t.trim()).filter(Boolean),
    status: form.status,
    seoTitle: form.seoTitle,
    seoDescription: form.seoDescription,
  }
  try {
    const res = props.post
      ? await $fetch<ApiSuccess<AdminBlogPost>>(`/api/v1/admin/blog/posts/${props.post.id}`, { method: 'PUT', body })
      : await $fetch<ApiSuccess<AdminBlogPost>>('/api/v1/admin/blog/posts', { method: 'POST', body })
    toast.success(form.status === 'published' ? 'مطلب منتشر شد.' : 'پیش‌نویس ذخیره شد.')
    emit('saved', res.data)
  } catch (error) {
    const parsed = parseApiError(error)
    fields.value = parsed.fields
    formError.value = parsed.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="grid gap-6 xl:grid-cols-[1fr_20rem]" novalidate @submit.prevent="save()">
    <div class="flex min-w-0 flex-col gap-6">
      <UiAlert v-if="formError" tone="danger">{{ formError }}</UiAlert>
      <UiCard class="flex flex-col gap-4">
        <UiInput v-model="form.title" label="عنوان" required :error="fields.title" />
        <UiTextarea v-model="form.excerpt" label="خلاصه (اختیاری)" hint="در فهرست مطالب نمایش داده می‌شود. خالی = از ابتدای متن." rows="2" maxlength="400" />
        <AdminMarkdownEditor v-model="form.content" label="متن مطلب" :error="fields.content" />
      </UiCard>
      <UiCard class="flex flex-col gap-4">
        <h2 class="text-lg">سئو</h2>
        <UiInput v-model="form.slug" label="نامک (آدرس)" hint="خالی = از روی عنوان ساخته می‌شود" :error="fields.slug" />
        <UiInput v-model="form.seoTitle" label="عنوان سئو" maxlength="70" :hint="`${formatNumber(form.seoTitle.length)}/۷۰`" />
        <UiTextarea v-model="form.seoDescription" label="توضیحات متا" maxlength="170" rows="2" :hint="`${formatNumber(form.seoDescription.length)}/۱۷۰`" />
      </UiCard>
    </div>

    <aside class="flex flex-col gap-6">
      <UiCard class="flex flex-col gap-4 xl:sticky xl:top-8">
        <p class="text-sm">وضعیت: <UiBadge :tone="form.status === 'published' ? 'success' : 'warning'">{{ form.status === 'published' ? 'منتشر شده' : 'پیش‌نویس' }}</UiBadge></p>
        <div class="flex flex-col gap-2">
          <p class="text-sm font-medium">تصویر شاخص</p>
          <div class="aspect-[16/10] overflow-hidden rounded-md bg-surface-muted">
            <CatalogMediaImage v-if="form.cover" :media="form.cover" sizes="320px" alt="" class="size-full object-cover" />
          </div>
          <div class="flex gap-2">
            <UiButton size="sm" variant="secondary" @click="coverPicker = true">{{ form.cover ? 'تغییر' : 'انتخاب تصویر' }}</UiButton>
            <UiButton v-if="form.cover" size="sm" variant="ghost" class="text-danger" @click="form.cover = null">حذف</UiButton>
          </div>
        </div>
        <UiSelect v-model="form.categoryId" label="دسته" :options="categoryOptions" :error="fields.categoryId" />
        <UiTextarea v-model="form.tags" label="برچسب‌ها" hint="با ویرگول جدا کنید" rows="2" />
        <div class="flex flex-col gap-2">
          <UiButton :loading="saving && form.status === 'published'" block @click="save('published')">{{ post?.status === 'published' ? 'به‌روزرسانی' : 'انتشار' }}</UiButton>
          <UiButton variant="secondary" :loading="saving && form.status === 'draft'" block @click="save('draft')">{{ post?.status === 'published' ? 'عدم انتشار (پیش‌نویس)' : 'ذخیره پیش‌نویس' }}</UiButton>
          <UiButton v-if="post?.status === 'published'" variant="ghost" block :to="`/blog/${post.slug}`" target="_blank">مشاهده در سایت</UiButton>
        </div>
      </UiCard>
    </aside>

    <AdminMediaPicker v-model:open="coverPicker" title="تصویر شاخص" @select="m => (form.cover = m[0] ?? null)" />
  </form>
</template>
