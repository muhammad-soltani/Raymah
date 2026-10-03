<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { AdminAttribute, AdminCategory, AdminProduct, MediaAsset } from '#shared/types/catalog'

const props = defineProps<{ product?: AdminProduct | null }>()
const emit = defineEmits<{ saved: [product: AdminProduct] }>()
const toast = useToast()

const [{ data: categories }, { data: attributes }] = await Promise.all([
  useFetch<ApiSuccess<AdminCategory[]>>('/api/v1/admin/categories', { key: 'admin-categories' }),
  useFetch<ApiSuccess<AdminAttribute[]>>('/api/v1/admin/attributes', { key: 'admin-attributes' }),
])
const attrList = computed(() => attributes.value?.data ?? [])
const attrOfValue = computed(() => new Map(attrList.value.flatMap(a => a.values.map(v => [v.id, a.id] as const))))

// ---------- form state (prices in Toman as typed; converted to Rial on save) ----------
interface VariantForm {
  id?: string
  sku: string
  price: string
  discountPrice: string
  stock: string
  isActive: boolean
  /** attributeId → valueId */
  values: Record<number, number | ''>
}

const p = props.product
const toToman = (rial: number | null | undefined) => (rial == null ? '' : String(rialToToman(rial)))

const variantAttrIds = ref<number[]>(p
  ? [...new Set(p.variants.flatMap(v => v.attributeValueIds.map(id => attrOfValue.value.get(id)!)).filter(Boolean))]
  : [])

const form = reactive({
  name: p?.name ?? '',
  slug: p?.slug ?? '',
  shortDescription: p?.shortDescription ?? '',
  description: p?.description ?? '',
  status: p?.status ?? 'draft',
  categoryId: (p?.categoryId ?? '') as number | '',
  tags: p?.tags.join('، ') ?? '',
  specValueIds: p?.attributeValueIds ?? [] as number[],
  images: (p?.images ?? []).map(i => ({ media: i.media, alt: i.alt ?? '' })),
  variants: (p?.variants.length ? p.variants : [null]).map((v): VariantForm => ({
    id: v?.id,
    sku: v?.sku ?? '',
    price: toToman(v?.price),
    discountPrice: toToman(v?.discountPrice),
    stock: v ? String(v.stock) : '1',
    isActive: v?.isActive ?? true,
    values: Object.fromEntries((v?.attributeValueIds ?? []).map(id => [attrOfValue.value.get(id)!, id])),
  })),
  seoTitle: p?.seoTitle ?? '',
  seoDescription: p?.seoDescription ?? '',
})

const fields = ref<Record<string, string>>({})
const formError = ref('')
const saving = ref(false)

// ---------- options ----------
const statusOptions = [
  { value: 'draft', label: 'پیش‌نویس (نمایش داده نمی‌شود)' },
  { value: 'published', label: 'منتشر شده' },
  { value: 'archived', label: 'بایگانی' },
]
const categoryOptions = computed(() => {
  const list = categories.value?.data ?? []
  const depth = (c: AdminCategory): number => (c.parentId ? 1 + depth(list.find(x => x.id === c.parentId)!) : 0)
  const ordered: AdminCategory[] = []
  const walk = (parentId: number | null) => list.filter(c => c.parentId === parentId).forEach((c) => {
    ordered.push(c)
    walk(c.id)
  })
  walk(null)
  return [{ value: '', label: 'بدون دسته' }, ...ordered.map(c => ({ value: c.id, label: `${'— '.repeat(depth(c))}${c.name}` }))]
})
const variantAttrs = computed(() => attrList.value.filter(a => variantAttrIds.value.includes(a.id)))
const specAttrs = computed(() => attrList.value.filter(a => !variantAttrIds.value.includes(a.id)))

function toggleVariantAttr(id: number) {
  variantAttrIds.value = variantAttrIds.value.includes(id) ? variantAttrIds.value.filter(x => x !== id) : [...variantAttrIds.value, id]
  // A spec value cannot also be a variant option.
  const attr = attrList.value.find(a => a.id === id)
  form.specValueIds = form.specValueIds.filter(v => !attr?.values.some(x => x.id === v))
}

function toggleSpec(valueId: number) {
  form.specValueIds = form.specValueIds.includes(valueId) ? form.specValueIds.filter(v => v !== valueId) : [...form.specValueIds, valueId]
}

function addVariant() {
  const last = form.variants.at(-1)
  form.variants.push({ sku: '', price: last?.price ?? '', discountPrice: '', stock: '1', isActive: true, values: {} })
}

function removeVariant(index: number) {
  form.variants.splice(index, 1)
}

// ---------- images ----------
const pickerOpen = ref(false)
function addImages(media: MediaAsset[]) {
  for (const m of media) if (!form.images.some(i => i.media.id === m.id)) form.images.push({ media: m, alt: m.alt ?? '' })
}
function moveImage(index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= form.images.length) return
  const [img] = form.images.splice(index, 1)
  form.images.splice(target, 0, img!)
}

// ---------- save ----------
const parseNumber = (v: string) => Number(toEnglishDigits(v).replace(/[,٬\s]/g, ''))

async function save() {
  formError.value = ''
  fields.value = {}
  const body = {
    name: form.name,
    slug: form.slug || undefined,
    shortDescription: form.shortDescription,
    description: form.description,
    status: form.status,
    categoryId: form.categoryId || null,
    tags: form.tags.split(/[,،\n]/).map(t => t.trim()).filter(Boolean),
    attributeValueIds: form.specValueIds,
    images: form.images.map(i => ({ mediaId: i.media.id, alt: i.alt })),
    variants: form.variants.map(v => ({
      id: v.id,
      sku: v.sku,
      price: parseNumber(v.price) * 10,
      discountPrice: v.discountPrice.trim() ? parseNumber(v.discountPrice) * 10 : null,
      stock: parseNumber(v.stock),
      isActive: v.isActive,
      attributeValueIds: variantAttrIds.value.map(a => v.values[a]).filter((x): x is number => typeof x === 'number'),
    })),
    seoTitle: form.seoTitle,
    seoDescription: form.seoDescription,
  }

  saving.value = true
  try {
    const res = props.product
      ? await $fetch<ApiSuccess<AdminProduct>>(`/api/v1/admin/products/${props.product.id}`, { method: 'PUT', body })
      : await $fetch<ApiSuccess<AdminProduct>>('/api/v1/admin/products', { method: 'POST', body })
    toast.success('محصول ذخیره شد.')
    emit('saved', res.data)
  } catch (error) {
    const parsed = parseApiError(error)
    fields.value = parsed.fields
    formError.value = parsed.message
    if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="grid gap-6 xl:grid-cols-[1fr_20rem]" novalidate @submit.prevent="save">
    <div class="flex min-w-0 flex-col gap-6">
      <UiAlert v-if="formError" tone="danger" :title="formError">
        <ul v-if="Object.keys(fields).length" class="mt-1 list-inside list-disc">
          <li v-for="(msg, key) in fields" :key="key">{{ msg }}</li>
        </ul>
      </UiAlert>

      <UiCard class="flex flex-col gap-4">
        <h2 class="text-lg">اطلاعات اصلی</h2>
        <UiInput v-model="form.name" label="نام محصول" required :error="fields.name" />
        <UiInput v-model="form.slug" label="نامک (آدرس)" hint="خالی بگذارید تا از نام ساخته شود. مثال: کیف-دستی-کتان" :error="fields.slug" />
        <UiTextarea v-model="form.shortDescription" label="توضیح کوتاه" hint="در فهرست محصولات و نتایج جستجو نمایش داده می‌شود." rows="2" :error="fields.shortDescription" />
        <UiTextarea v-model="form.description" label="توضیحات کامل" rows="8" :error="fields.description" />
      </UiCard>

      <UiCard class="flex flex-col gap-4">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-lg">تصاویر</h2>
          <UiButton size="sm" variant="secondary" @click="pickerOpen = true">افزودن تصویر</UiButton>
        </div>
        <p v-if="!form.images.length" class="text-sm text-muted">هنوز تصویری انتخاب نشده است. اولین تصویر، تصویر اصلی محصول است.</p>
        <ul v-else class="flex flex-col gap-3">
          <li v-for="(img, i) in form.images" :key="img.media.id" class="flex items-center gap-3 rounded-md border border-border p-2">
            <div class="size-16 shrink-0 overflow-hidden rounded-md bg-surface-muted">
              <CatalogMediaImage :media="img.media" size="thumb" sizes="64px" alt="" class="size-full object-cover" />
            </div>
            <div class="flex min-w-0 flex-1 flex-col gap-1">
              <UiBadge v-if="i === 0" tone="primary" class="self-start">تصویر اصلی</UiBadge>
              <UiInput v-model="img.alt" :aria-label="`متن جایگزین تصویر ${i + 1}`" placeholder="متن جایگزین (برای سئو و دسترس‌پذیری)" />
            </div>
            <div class="flex shrink-0 flex-col gap-1 sm:flex-row">
              <UiButton size="sm" variant="ghost" :disabled="i === 0" aria-label="انتقال به بالا" @click="moveImage(i, -1)">▲</UiButton>
              <UiButton size="sm" variant="ghost" :disabled="i === form.images.length - 1" aria-label="انتقال به پایین" @click="moveImage(i, 1)">▼</UiButton>
              <UiButton size="sm" variant="ghost" class="text-danger" aria-label="حذف تصویر" @click="form.images.splice(i, 1)">✕</UiButton>
            </div>
          </li>
        </ul>
      </UiCard>

      <UiCard class="flex flex-col gap-4">
        <div>
          <h2 class="text-lg">قیمت، موجودی و تنوع‌ها</h2>
          <p class="mt-1 text-sm text-muted">
            اگر محصول در رنگ یا اندازه‌های مختلف عرضه می‌شود، ویژگی تنوع را انتخاب کنید و برای هر ترکیب یک ردیف بسازید.
            <NuxtLink to="/admin/attributes" target="_blank" class="text-primary hover:underline">مدیریت ویژگی‌ها</NuxtLink>
          </p>
        </div>
        <div v-if="attrList.length" class="flex flex-wrap gap-2" role="group" aria-label="ویژگی‌های تنوع">
          <button
            v-for="attr in attrList"
            :key="attr.id"
            type="button"
            class="rounded-full border px-3 py-1 text-sm"
            :class="variantAttrIds.includes(attr.id) ? 'border-primary bg-accent text-accent-fg' : 'border-border text-muted'"
            :aria-pressed="variantAttrIds.includes(attr.id)"
            @click="toggleVariantAttr(attr.id)"
          >
            {{ attr.name }}
          </button>
        </div>

        <div class="flex flex-col gap-3">
          <div v-for="(v, i) in form.variants" :key="v.id ?? `new-${i}`" class="rounded-md border border-border p-3">
            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <UiSelect
                v-for="attr in variantAttrs"
                :key="attr.id"
                v-model="v.values[attr.id]"
                :label="attr.name"
                placeholder="انتخاب"
                :options="attr.values.map(x => ({ value: x.id, label: x.value }))"
              />
              <UiInput v-model="v.price" label="قیمت (تومان)" inputmode="numeric" ltr :error="fields[`variants.${i}.price`]" />
              <UiInput v-model="v.discountPrice" label="قیمت با تخفیف" inputmode="numeric" ltr hint="اختیاری" :error="fields[`variants.${i}.discountPrice`]" />
              <UiInput v-model="v.stock" label="موجودی" inputmode="numeric" ltr :error="fields[`variants.${i}.stock`]" />
              <UiInput v-model="v.sku" label="SKU" ltr hint="اختیاری" :error="fields[`variants.${i}.sku`]" />
            </div>
            <p v-if="fields[`variants.${i}.attributeValueIds`]" class="mt-2 text-xs text-danger">{{ fields[`variants.${i}.attributeValueIds`] }}</p>
            <div class="mt-3 flex items-center justify-between">
              <label class="flex items-center gap-2 text-sm">
                <input v-model="v.isActive" type="checkbox" class="size-4 accent-(--primary)">
                فعال
              </label>
              <UiButton v-if="form.variants.length > 1" size="sm" variant="ghost" class="text-danger" @click="removeVariant(i)">حذف تنوع</UiButton>
            </div>
          </div>
        </div>
        <UiButton v-if="variantAttrIds.length" variant="secondary" class="self-start" @click="addVariant">افزودن تنوع</UiButton>
      </UiCard>

      <UiCard v-if="specAttrs.some(a => a.values.length)" class="flex flex-col gap-4">
        <div>
          <h2 class="text-lg">مشخصات</h2>
          <p class="mt-1 text-sm text-muted">ویژگی‌هایی مثل جنس پارچه که در صفحه محصول و فیلترها نمایش داده می‌شوند.</p>
        </div>
        <fieldset v-for="attr in specAttrs" :key="attr.id">
          <legend class="mb-2 text-sm font-medium">{{ attr.name }}</legend>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="val in attr.values"
              :key="val.id"
              type="button"
              class="rounded-full border px-3 py-1 text-sm"
              :class="form.specValueIds.includes(val.id) ? 'border-primary bg-accent text-accent-fg' : 'border-border text-muted'"
              :aria-pressed="form.specValueIds.includes(val.id)"
              @click="toggleSpec(val.id)"
            >
              {{ val.value }}
            </button>
          </div>
        </fieldset>
      </UiCard>

      <UiCard class="flex flex-col gap-4">
        <h2 class="text-lg">سئو</h2>
        <UiInput v-model="form.seoTitle" label="عنوان سئو" :hint="`${formatNumber(form.seoTitle.length)}/۷۰ — خالی = نام محصول`" maxlength="70" :error="fields.seoTitle" />
        <UiTextarea v-model="form.seoDescription" label="توضیحات متا" :hint="`${formatNumber(form.seoDescription.length)}/۱۷۰ — خالی = توضیح کوتاه`" maxlength="170" rows="2" :error="fields.seoDescription" />
      </UiCard>
    </div>

    <aside class="flex flex-col gap-6">
      <UiCard class="flex flex-col gap-4 xl:sticky xl:top-8">
        <UiSelect v-model="form.status" label="وضعیت" :options="statusOptions" />
        <UiSelect v-model="form.categoryId" label="دسته‌بندی" :options="categoryOptions" :error="fields.categoryId" />
        <UiTextarea v-model="form.tags" label="برچسب‌ها" hint="با ویرگول جدا کنید. مثال: هدیه، کتان" rows="2" />
        <UiButton type="submit" size="lg" block :loading="saving">ذخیره محصول</UiButton>
        <UiButton v-if="product && product.status === 'published'" variant="ghost" block :to="`/products/${product.slug}`" target="_blank">
          مشاهده در فروشگاه
        </UiButton>
      </UiCard>
    </aside>

    <AdminMediaPicker v-model:open="pickerOpen" multiple title="انتخاب تصاویر محصول" @select="addImages" />
  </form>
</template>
