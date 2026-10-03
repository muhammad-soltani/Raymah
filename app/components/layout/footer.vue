<script lang="ts" setup>
const store = useStoreConfig()

const socials = computed(() => [
  { label: 'ایتا', href: store.value.social.eitaa },
  { label: 'اینستاگرام', href: store.value.social.instagram },
  { label: 'تلگرام', href: store.value.social.telegram },
].filter(s => s.href))

const year = jalaliYear()
</script>

<template>
  <footer class="mt-24 border-t border-border bg-surface-muted/60">
    <div class="container-page grid gap-10 py-12 md:grid-cols-3">
      <div class="flex flex-col gap-3">
        <div class="flex items-center gap-3">
          <img :src="store.logoSmall" alt="" width="48" height="48" loading="lazy" class="size-12 rounded-md object-cover">
          <div>
            <p class="text-lg font-bold text-primary">{{ store.name }}</p>
            <p class="text-sm text-muted">{{ store.tagline }}</p>
          </div>
        </div>
        <p class="max-w-xs text-sm leading-7 text-muted">{{ store.seo.defaultDescription }}</p>
      </div>

      <nav aria-label="پیوندهای فوتر">
        <h2 class="mb-3 text-sm">دسترسی سریع</h2>
        <ul class="flex flex-col gap-2 text-sm">
          <li v-for="item in mainNav" :key="item.to">
            <NuxtLink :to="item.to" class="text-muted hover:text-primary">{{ item.label }}</NuxtLink>
          </li>
        </ul>
      </nav>

      <div>
        <h2 class="mb-3 text-sm">ارتباط با ما</h2>
        <ul class="flex flex-col gap-2 text-sm text-muted">
          <li v-if="store.contact.phone" class="flex items-center gap-2">
            <UiIcon name="phone" :size="16" />
            <a :href="`tel:${store.contact.phone}`" dir="ltr" class="hover:text-primary">{{ store.contact.phone }}</a>
          </li>
          <li v-if="store.contact.email" class="flex items-center gap-2">
            <UiIcon name="mail" :size="16" />
            <a :href="`mailto:${store.contact.email}`" dir="ltr" class="hover:text-primary">{{ store.contact.email }}</a>
          </li>
          <li v-if="store.contact.address" class="flex items-start gap-2">
            <UiIcon name="pin" :size="16" class="mt-1" />
            <span>{{ store.contact.address }}</span>
          </li>
        </ul>
        <ul v-if="socials.length" class="mt-4 flex flex-wrap gap-2">
          <li v-for="s in socials" :key="s.href">
            <a :href="s.href" target="_blank" rel="noopener" class="inline-flex rounded-full border border-border bg-surface px-3 py-1 text-xs text-text hover:border-primary hover:text-primary">
              {{ s.label }}
            </a>
          </li>
        </ul>
      </div>
    </div>
    <div class="border-t border-border">
      <p class="container-page py-4 text-center text-xs text-muted">
        © {{ year }} {{ store.name }} — تمامی حقوق محفوظ است.
      </p>
    </div>
  </footer>
</template>
