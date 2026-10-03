<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { PublicReview, RatingSummary, ReviewStatus } from '#shared/types/content'

const props = defineProps<{ productSlug: string }>()
const { loggedIn } = useAuth()
const route = useRoute()
const toast = useToast()

const page = ref(1)
const { data, status } = await useFetch<ApiSuccess<PublicReview[], PaginationMeta & { summary: RatingSummary }>>(
  () => `/api/v1/products/${encodeURIComponent(props.productSlug)}/reviews`,
  { query: computed(() => ({ page: page.value, perPage: 5 })), key: computed(() => `reviews:${props.productSlug}:${page.value}`) },
)
const summary = computed(() => data.value?.meta?.summary)

// The signed-in user's own review (loaded client-side; it is private).
const mine = ref<(PublicReview & { status: ReviewStatus }) | null>(null)
const formOpen = ref(false)
const rating = ref(0)
const text = ref('')
const saving = ref(false)
const fields = ref<Record<string, string>>({})

onMounted(async () => {
  if (!loggedIn.value) return
  try {
    mine.value = (await $fetch<ApiSuccess<typeof mine.value>>(`/api/v1/products/${encodeURIComponent(props.productSlug)}/my-review`)).data
  } catch {
    // Not critical; the form still works.
  }
})

function openForm() {
  rating.value = mine.value?.rating ?? 0
  text.value = mine.value?.text ?? ''
  fields.value = {}
  formOpen.value = true
}

async function submit() {
  saving.value = true
  fields.value = {}
  try {
    const res = await $fetch<ApiSuccess<NonNullable<typeof mine.value>>>(`/api/v1/products/${encodeURIComponent(props.productSlug)}/reviews`, {
      method: 'POST',
      body: { rating: rating.value, text: text.value },
    })
    mine.value = res.data
    formOpen.value = false
    toast.success('نظر شما ثبت شد و پس از بررسی نمایش داده می‌شود.')
  } catch (error) {
    const parsed = parseApiError(error)
    fields.value = parsed.fields
    if (!Object.keys(parsed.fields).length) toast.error(parsed.message)
  } finally {
    saving.value = false
  }
}

const statusText = { pending: 'در انتظار بررسی', approved: 'منتشر شده', rejected: 'تأیید نشد' } as const
</script>

<template>
  <section class="mt-16" aria-labelledby="reviews-title">
    <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
      <h2 id="reviews-title" class="text-xl">نظرات خریداران</h2>
      <UiButton v-if="loggedIn" variant="secondary" size="sm" @click="openForm">{{ mine ? 'ویرایش نظر من' : 'نوشتن نظر' }}</UiButton>
      <UiButton v-else variant="secondary" size="sm" :to="{ path: '/auth/login', query: { redirect: route.fullPath } }">برای ثبت نظر وارد شوید</UiButton>
    </div>

    <div class="grid gap-8 md:grid-cols-[16rem_1fr]">
      <div v-if="summary && summary.count" class="flex flex-col gap-3">
        <div class="flex items-center gap-3">
          <span class="text-4xl font-bold">{{ formatNumber(summary.average) }}</span>
          <div>
            <UiStarRating :value="summary.average" />
            <p class="text-xs text-muted">از {{ formatNumber(summary.count) }} نظر</p>
          </div>
        </div>
        <ul class="flex flex-col gap-1.5 text-xs" aria-label="توزیع امتیازها">
          <li v-for="n in [5, 4, 3, 2, 1]" :key="n" class="flex items-center gap-2">
            <span class="w-3">{{ formatNumber(n) }}</span>
            <span class="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted">
              <span class="block h-full rounded-full bg-warning" :style="{ width: `${(summary.distribution[n - 1]! / summary.count) * 100}%` }" />
            </span>
            <span class="w-6 text-end text-muted">{{ formatNumber(summary.distribution[n - 1]!) }}</span>
          </li>
        </ul>
      </div>

      <div class="min-w-0" :class="!(summary && summary.count) && 'md:col-span-2'">
        <UiAlert v-if="mine && mine.status !== 'approved'" :tone="mine.status === 'rejected' ? 'warning' : 'info'" class="mb-4">
          نظر شما: {{ statusText[mine.status] }}.
          <template v-if="mine.status === 'pending'"> پس از تأیید مدیر نمایش داده می‌شود.</template>
        </UiAlert>

        <UiLoadingState v-if="status === 'pending' && !data" />
        <p v-else-if="!data?.data.length" class="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted">
          هنوز نظری برای این محصول ثبت نشده است. اولین نفر باشید!
        </p>
        <ul v-else class="divide-y divide-border">
          <li v-for="r in data.data" :key="r.id" class="py-4">
            <div class="mb-2 flex flex-wrap items-center gap-2">
              <UiStarRating :value="r.rating" :size="14" />
              <span class="text-sm font-medium">{{ r.authorName }}</span>
              <UiBadge v-if="r.isVerifiedPurchase" tone="success">خریدار</UiBadge>
              <span class="text-xs text-muted">{{ formatDate(r.createdAt) }}</span>
            </div>
            <p class="whitespace-pre-line text-sm leading-7">{{ r.text }}</p>
          </li>
        </ul>
        <UiPagination v-if="data?.meta && data.meta.total > data.meta.perPage" class="mt-4" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="p => (page = p)" />
      </div>
    </div>

    <UiModal v-model:open="formOpen" :title="mine ? 'ویرایش نظر' : 'نظر شما درباره این محصول'">
      <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
        <div>
          <p class="mb-2 text-sm font-medium">امتیاز شما</p>
          <UiStarRating v-model="rating" label="امتیاز شما" />
          <p v-if="fields.rating" class="mt-1 text-xs text-danger">{{ fields.rating }}</p>
        </div>
        <UiTextarea v-model="text" label="نظر شما" placeholder="از کیفیت دوخت، پارچه یا تجربه خریدتان بنویسید." rows="5" maxlength="2000" :error="fields.text" />
        <p class="text-xs text-muted">نظرها پس از بررسی منتشر می‌شوند. ویرایش نظر، آن را دوباره به صف بررسی می‌فرستد.</p>
        <div class="flex justify-end gap-2">
          <UiButton variant="ghost" @click="formOpen = false">انصراف</UiButton>
          <UiButton type="submit" :loading="saving" :disabled="!rating">ثبت نظر</UiButton>
        </div>
      </form>
    </UiModal>
  </section>
</template>
