<script lang="ts" setup>
const store = useStoreConfig()
const { user } = useAuth()

useSeoPage({
  title: 'تماس با ما',
  description: () => `راه‌های ارتباط با ${store.value.name} و ثبت سفارش اختصاصی.`,
  canonicalPath: '/contact',
})

const form = reactive({
  name: [user.value?.firstName, user.value?.lastName].filter(Boolean).join(' '),
  phone: user.value?.phone ?? '',
  email: user.value?.email ?? '',
  subject: '',
  message: '',
  website: '', // honeypot, hidden from people
})
const sending = ref(false)
const sent = ref(false)
const formError = ref('')
const fields = ref<Record<string, string>>({})

async function submit() {
  sending.value = true
  formError.value = ''
  fields.value = {}
  try {
    await $fetch('/api/v1/contact', { method: 'POST', body: form })
    sent.value = true
  } catch (error) {
    const parsed = parseApiError(error)
    fields.value = parsed.fields
    formError.value = Object.keys(parsed.fields).length ? '' : parsed.message
  } finally {
    sending.value = false
  }
}

const socials = computed(() => [
  { label: 'ایتا', href: store.value.social.eitaa },
  { label: 'اینستاگرام', href: store.value.social.instagram },
  { label: 'تلگرام', href: store.value.social.telegram },
].filter(s => s.href))
</script>

<template>
  <div class="container-page py-8 md:py-12">
    <CatalogBreadcrumbs class="mb-6" :items="[{ name: 'تماس با ما', to: '/contact' }]" />
    <div class="grid gap-8 lg:grid-cols-[1fr_20rem]">
      <div>
        <h1 class="text-3xl">تماس با ما</h1>
        <p class="mt-3 max-w-xl leading-8 text-muted">
          سؤالی درباره محصولات دارید یا سفارش اختصاصی می‌خواهید؟ پیام بگذارید؛ در اولین فرصت پاسخ می‌دهیم.
        </p>

        <UiCard class="mt-8">
          <div v-if="sent" class="py-6 text-center" role="status">
            <div class="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-success/12 text-success"><UiIcon name="check" :size="28" /></div>
            <h2 class="text-xl">پیام شما رسید</h2>
            <p class="mt-2 text-muted">ممنون از پیام شما. به‌زودی از طریق اطلاعات تماسی که گذاشتید پاسخ می‌دهیم.</p>
            <UiButton class="mt-6" variant="secondary" to="/products">مشاهده محصولات</UiButton>
          </div>
          <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="submit">
            <UiAlert v-if="formError" tone="danger">{{ formError }}</UiAlert>
            <UiInput v-model="form.name" label="نام" autocomplete="name" required :error="fields.name" />
            <div class="grid gap-4 sm:grid-cols-2">
              <UiInput v-model="form.phone" label="شماره موبایل" type="tel" autocomplete="tel" ltr :error="fields.phone" hint="موبایل یا ایمیل برای پاسخ" />
              <UiInput v-model="form.email" label="ایمیل" type="email" autocomplete="email" ltr :error="fields.email" />
            </div>
            <UiInput v-model="form.subject" label="موضوع (اختیاری)" :error="fields.subject" />
            <UiTextarea v-model="form.message" label="پیام شما" rows="6" maxlength="3000" required :error="fields.message" />
            <!-- Honeypot: invisible to people and screen readers; bots tend to fill it. -->
            <div class="absolute -start-[9999px] h-0 overflow-hidden" aria-hidden="true">
              <label>وب‌سایت <input v-model="form.website" type="text" name="website" tabindex="-1" autocomplete="off"></label>
            </div>
            <div><UiButton type="submit" size="lg" :loading="sending">ارسال پیام</UiButton></div>
          </form>
        </UiCard>
      </div>

      <aside class="flex flex-col gap-4">
        <UiCard>
          <h2 class="mb-4 text-lg">راه‌های ارتباطی</h2>
          <ul class="flex flex-col gap-3 text-sm">
            <li v-if="store.contact.phone" class="flex items-center gap-2"><UiIcon name="phone" :size="18" class="text-primary" /><a :href="`tel:${store.contact.phone}`" dir="ltr">{{ store.contact.phone }}</a></li>
            <li v-if="store.contact.email" class="flex items-center gap-2"><UiIcon name="mail" :size="18" class="text-primary" /><a :href="`mailto:${store.contact.email}`" dir="ltr">{{ store.contact.email }}</a></li>
            <li v-if="store.contact.address" class="flex items-start gap-2"><UiIcon name="pin" :size="18" class="mt-1 text-primary" /><span class="leading-7">{{ store.contact.address }}</span></li>
          </ul>
          <ul v-if="socials.length" class="mt-4 flex flex-wrap gap-2">
            <li v-for="s in socials" :key="s.href">
              <a :href="s.href" target="_blank" rel="noopener" class="inline-flex rounded-full border border-border px-4 py-1.5 text-sm hover:border-primary hover:text-primary">{{ s.label }}</a>
            </li>
          </ul>
        </UiCard>
      </aside>
    </div>
  </div>
</template>
