<script lang="ts" setup>
import type { IconName } from '~/components/ui/Icon.vue'
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { CategoryNode, ProductCardData } from '#shared/types/catalog'

const store = useStoreConfig()

useSeoPage({
  title: () => store.value.seo.defaultTitle,
  description: () => store.value.seo.defaultDescription,
  canonicalPath: '/',
})
// The home title is already complete ("رایماه | …"); don't append the store name again.
// The hero image is the largest element on screen: let the browser fetch it right away.
useHead({
  titleTemplate: null,
  link: [{ key: 'hero-preload', rel: 'preload', as: 'image', href: () => store.value.logo, fetchpriority: 'high' }],
})

const [{ data: categories }, { data: latest }] = await Promise.all([
  useFetch<ApiSuccess<CategoryNode[]>>('/api/v1/categories', { key: 'home-categories' }),
  useFetch<ApiSuccess<ProductCardData[], PaginationMeta>>('/api/v1/products', { query: { perPage: 8 }, key: 'home-latest' }),
])

// Read config during setup: the computed below also runs while rendering <head>, outside the Nuxt context.
const appUrl = useRuntimeConfig().public.appUrl
useHead({
  script: [{
    key: 'ld-website',
    type: 'application/ld+json',
    innerHTML: computed(() => {
      return toJsonLd({
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'Organization', 'name': store.value.name, 'alternateName': store.value.nameEn, 'url': appUrl, 'logo': new URL(store.value.logo, appUrl).href, 'sameAs': Object.values(store.value.social).filter(Boolean) },
          { '@type': 'WebSite', 'name': store.value.name, 'url': appUrl, 'inLanguage': 'fa-IR', 'potentialAction': { '@type': 'SearchAction', 'target': `${appUrl}/products?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
        ],
      })
    }),
  }],
})

const values: { icon: IconName, title: string, text: string }[] = [
  { icon: 'scissors', title: 'دست‌دوز', text: 'هر محصول با دست و با حوصله دوخته می‌شود؛ نه در خط تولید.' },
  { icon: 'sparkle', title: 'دقت در جزئیات', text: 'از انتخاب پارچه تا آخرین کوک، به ریزترین جزئیات اهمیت می‌دهیم.' },
  { icon: 'heart', title: 'سفارشی برای شما', text: 'کیف، کوله یا جعبه‌ای که با سلیقه و نیاز شما ساخته شود.' },
]
</script>

<template>
  <div>
    <section class="relative overflow-hidden">
      <div class="absolute inset-0 -z-10 bg-linear-to-b from-accent/60 to-bg" aria-hidden="true" />
      <div class="container-page grid items-center gap-10 py-16 md:grid-cols-2 md:py-24">
        <div class="flex flex-col items-start gap-6">
          <UiBadge tone="primary">{{ store.tagline }}</UiBadge>
          <h1 class="text-3xl leading-snug md:text-5xl md:leading-tight">
            محصولات دست‌دوز،
            <span class="text-primary">ساخته‌شده با عشق</span>
          </h1>
          <p class="max-w-md text-base leading-8 text-muted md:text-lg">
            {{ store.seo.defaultDescription }}
          </p>
          <div class="flex flex-wrap gap-3">
            <UiButton to="/products" size="lg">مشاهده محصولات</UiButton>
            <UiButton to="/contact" variant="secondary" size="lg">سفارش اختصاصی</UiButton>
          </div>
        </div>
        <div class="mx-auto w-full max-w-sm md:max-w-md">
          <img
            :src="store.logo"
            :alt="`لوگوی ${store.name}`"
            width="640"
            height="640"
            fetchpriority="high"
            class="aspect-square w-full rounded-xl object-cover shadow-pop"
          >
        </div>
      </div>
    </section>

    <section v-if="categories?.data.length" class="container-page pt-16" aria-labelledby="cats-title">
      <h2 id="cats-title" class="mb-6 text-2xl">دسته‌بندی‌ها</h2>
      <ul class="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-5">
        <li v-for="cat in categories.data" :key="cat.id">
          <NuxtLink :to="`/products/category/${cat.slug}`" class="group relative block aspect-[4/3] overflow-hidden rounded-lg border border-border bg-accent">
            <CatalogMediaImage v-if="cat.image" :media="cat.image" alt="" sizes="(min-width: 768px) 25vw, 50vw" class="size-full object-cover transition-transform duration-500 group-hover:scale-105" />
            <span class="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/60 to-transparent p-3 pt-10 font-medium text-white md:p-4 md:text-lg">{{ cat.name }}</span>
          </NuxtLink>
        </li>
      </ul>
    </section>

    <section v-if="latest?.data.length" class="container-page pt-16" aria-labelledby="latest-title">
      <div class="mb-6 flex items-end justify-between gap-4">
        <h2 id="latest-title" class="text-2xl">تازه‌ها</h2>
        <NuxtLink to="/products" class="text-sm text-primary hover:underline">مشاهده همه</NuxtLink>
      </div>
      <ul class="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
        <li v-for="p in latest.data" :key="p.id">
          <CatalogProductCard :product="p" />
        </li>
      </ul>
    </section>

    <section class="container-page py-16" aria-labelledby="values-title">
      <h2 id="values-title" class="mb-10 text-center text-2xl">چرا {{ store.name }}؟</h2>
      <ul class="grid gap-5 md:grid-cols-3">
        <li v-for="v in values" :key="v.title">
          <UiCard class="h-full">
            <div class="mb-4 grid size-12 place-items-center rounded-full bg-accent text-accent-fg">
              <UiIcon :name="v.icon" :size="22" />
            </div>
            <h3 class="mb-2 text-lg">{{ v.title }}</h3>
            <p class="text-sm leading-7 text-muted">{{ v.text }}</p>
          </UiCard>
        </li>
      </ul>
    </section>
  </div>
</template>
