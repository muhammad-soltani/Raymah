<script lang="ts" setup>
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

const isNotFound = computed(() => props.error.statusCode === 404)
const isForbidden = computed(() => props.error.statusCode === 403)

const heading = computed(() => isNotFound.value
  ? 'صفحه‌ای که دنبالش بودید پیدا نشد'
  : isForbidden.value ? 'به این بخش دسترسی ندارید' : 'مشکلی پیش آمد')
const description = computed(() => isNotFound.value
  ? 'ممکن است آدرس اشتباه باشد یا این صفحه هنوز آماده نشده باشد.'
  : isForbidden.value ? 'اگر فکر می‌کنید باید دسترسی داشته باشید، با مدیر فروشگاه تماس بگیرید.' : 'لطفاً کمی بعد دوباره تلاش کنید.')

useSeoMeta({
  title: () => heading.value,
  robots: 'noindex',
})
</script>

<template>
  <NuxtLayout>
    <section class="container-page flex flex-col items-center gap-4 py-24 text-center">
      <p class="text-6xl font-bold text-primary">{{ formatNumber(error.statusCode ?? 500) }}</p>
      <h1 class="text-2xl">{{ heading }}</h1>
      <p class="max-w-md text-muted">{{ description }}</p>
      <UiButton class="mt-4" @click="clearError({ redirect: '/' })">بازگشت به صفحه اصلی</UiButton>
    </section>
  </NuxtLayout>
</template>
