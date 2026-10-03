<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { MediaAsset } from '#shared/types/catalog'
import type { StoreConfig } from '#shared/types/store'
import { contrastRatio, HEX_COLOR } from '#shared/utils/color'

definePageMeta({ layout: 'admin', middleware: 'admin' })
useSeoMeta({ title: 'تنظیمات', robots: 'noindex' })

const toast = useToast()
const storeState = useStoreConfig()
const { data, error } = await useFetch<ApiSuccess<StoreConfig>>('/api/v1/admin/settings')
if (error.value || !data.value) throw createError({ statusCode: 403, fatal: true })

const s = data.value.data
const form = reactive({
  name: s.name,
  nameEn: s.nameEn,
  tagline: s.tagline,
  logo: s.logo,
  logoSmall: s.logoSmall,
  contact: { ...s.contact },
  social: { ...s.social },
  theme: { ...s.theme },
  seo: { ...s.seo },
  // Shipping is edited in Toman.
  flatFee: String(rialToToman(s.shipping.flatFee)),
  freeOver: s.shipping.freeOver === null ? '' : String(rialToToman(s.shipping.freeOver)),
})
const fields = ref<Record<string, string>>({})
const saving = ref(false)
const logoPicker = ref(false)

const contrast = computed(() => (HEX_COLOR.test(form.theme.primaryColor) ? contrastRatio(form.theme.primaryColor, '#ffffff') : 0))
const parseToman = (v: string) => Number(toEnglishDigits(v).replace(/[,٬\s]/g, ''))

function pickLogo(media: MediaAsset[]) {
  if (media[0]) {
    form.logo = media[0].sizes.card.url
    form.logoSmall = media[0].sizes.thumb.url
  }
}

async function save() {
  saving.value = true
  fields.value = {}
  const body = {
    name: form.name, nameEn: form.nameEn, tagline: form.tagline, logo: form.logo, logoSmall: form.logoSmall,
    contact: form.contact, social: form.social, theme: form.theme, seo: form.seo,
    shipping: {
      flatFee: parseToman(form.flatFee) * 10,
      freeOver: form.freeOver.trim() ? parseToman(form.freeOver) * 10 : null,
    },
  }
  try {
    const res = await $fetch<ApiSuccess<StoreConfig>>('/api/v1/admin/settings', { method: 'PUT', body })
    storeState.value = res.data // header, footer, colors update immediately
    toast.success('تنظیمات ذخیره شد و روی سایت اعمال شد.')
  } catch (e) {
    const parsed = parseApiError(e)
    fields.value = parsed.fields
    toast.error(Object.values(parsed.fields)[0] ?? parsed.message)
  } finally {
    saving.value = false
  }
}

const colorFields = [
  { key: 'primaryColor', label: 'رنگ اصلی', hint: 'دکمه‌ها و پیوندها' },
  { key: 'secondaryColor', label: 'رنگ دوم', hint: 'متن روی پس‌زمینه‌های روشن' },
  { key: 'accentColor', label: 'رنگ پس‌زمینه ملایم', hint: 'نشان‌ها و پس‌زمینه‌ها' },
] as const
</script>

<template>
  <form class="flex flex-col gap-6" novalidate @submit.prevent="save">
    <AdminPageHeader title="تنظیمات فروشگاه" description="تغییرات بلافاصله روی سایت اعمال می‌شوند.">
      <UiButton type="submit" :loading="saving">ذخیره تنظیمات</UiButton>
    </AdminPageHeader>

    <div class="grid gap-6 xl:grid-cols-2">
      <UiCard class="flex flex-col gap-4">
        <h2 class="text-lg">هویت فروشگاه</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <UiInput v-model="form.name" label="نام فروشگاه" :error="fields.name" />
          <UiInput v-model="form.nameEn" label="نام انگلیسی" ltr :error="fields.nameEn" />
        </div>
        <UiInput v-model="form.tagline" label="شعار" :error="fields.tagline" />
        <div class="flex items-center gap-4">
          <img :src="form.logo" alt="" width="64" height="64" class="size-16 rounded-md border border-border object-cover">
          <div class="flex flex-col gap-1">
            <UiButton size="sm" variant="secondary" @click="logoPicker = true">تغییر لوگو</UiButton>
            <p class="text-xs text-muted">تصویر مربعی، حداقل ۵۱۲ پیکسل</p>
            <p v-if="fields.logo" class="text-xs text-danger">{{ fields.logo }}</p>
          </div>
        </div>
      </UiCard>

      <UiCard class="flex flex-col gap-4">
        <h2 class="text-lg">اطلاعات تماس</h2>
        <UiInput v-model="form.contact.phone" label="تلفن" ltr :error="fields['contact.phone']" />
        <UiInput v-model="form.contact.email" label="ایمیل" type="email" ltr :error="fields['contact.email']" />
        <UiTextarea v-model="form.contact.address" label="نشانی" rows="2" :error="fields['contact.address']" />
      </UiCard>

      <UiCard class="flex flex-col gap-4">
        <h2 class="text-lg">شبکه‌های اجتماعی</h2>
        <UiInput v-model="form.social.eitaa" label="ایتا" placeholder="https://eitaa.com/…" ltr :error="fields['social.eitaa']" />
        <UiInput v-model="form.social.instagram" label="اینستاگرام" placeholder="https://instagram.com/…" ltr :error="fields['social.instagram']" />
        <UiInput v-model="form.social.telegram" label="تلگرام" placeholder="https://t.me/…" ltr :error="fields['social.telegram']" />
        <UiInput v-model="form.social.website" label="وب‌سایت" ltr :error="fields['social.website']" />
      </UiCard>

      <UiCard class="flex flex-col gap-4">
        <h2 class="text-lg">رنگ‌های برند</h2>
        <div v-for="c in colorFields" :key="c.key" class="flex items-center gap-3">
          <input v-model="form.theme[c.key]" type="color" class="h-11 w-14 cursor-pointer rounded-md border border-border bg-surface" :aria-label="c.label">
          <div class="flex-1"><UiInput v-model="form.theme[c.key]" :label="c.label" :hint="c.hint" ltr :error="fields[`theme.${c.key}`]" /></div>
        </div>
        <div class="flex flex-wrap items-center gap-3 rounded-md bg-surface-muted p-3">
          <span class="rounded-md px-4 py-2 text-sm font-medium text-white" :style="{ background: form.theme.primaryColor }">نمونه دکمه</span>
          <span class="rounded-full px-3 py-1 text-xs" :style="{ background: form.theme.accentColor, color: form.theme.secondaryColor }">نمونه نشان</span>
          <span class="text-xs" :class="contrast >= 4.5 ? 'text-success' : 'text-danger'">
            کنتراست متن دکمه: {{ formatNumber(Math.round(contrast * 10) / 10) }}
            {{ contrast >= 4.5 ? '— خوانا' : '— کم؛ رنگ تیره‌تری انتخاب کنید' }}
          </span>
        </div>
      </UiCard>

      <UiCard class="flex flex-col gap-4">
        <h2 class="text-lg">سئوی پیش‌فرض</h2>
        <UiInput v-model="form.seo.defaultTitle" label="عنوان صفحه اصلی" maxlength="70" :hint="`${formatNumber(form.seo.defaultTitle.length)}/۷۰`" :error="fields['seo.defaultTitle']" />
        <UiTextarea v-model="form.seo.defaultDescription" label="توضیحات پیش‌فرض" maxlength="170" rows="3" :hint="`${formatNumber(form.seo.defaultDescription.length)}/۱۷۰ — برای صفحه‌هایی که توضیح جداگانه ندارند`" :error="fields['seo.defaultDescription']" />
      </UiCard>

      <UiCard class="flex flex-col gap-4">
        <h2 class="text-lg">هزینه ارسال</h2>
        <UiInput v-model="form.flatFee" label="هزینه ارسال (تومان)" inputmode="numeric" ltr hint="۰ = ارسال رایگان برای همه سفارش‌ها" :error="fields['shipping.flatFee']" />
        <UiInput v-model="form.freeOver" label="ارسال رایگان از مبلغ (تومان)" inputmode="numeric" ltr hint="خالی = بدون ارسال رایگان" :error="fields['shipping.freeOver']" />
      </UiCard>
    </div>

    <div><UiButton type="submit" size="lg" :loading="saving">ذخیره تنظیمات</UiButton></div>
    <AdminMediaPicker v-model:open="logoPicker" title="انتخاب لوگو" @select="pickLogo" />
  </form>
</template>
