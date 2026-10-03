<script lang="ts" setup>
import type { ApiSuccess, PaginationMeta } from '#shared/types/api'
import type { AdminMedia, MediaAsset } from '#shared/types/catalog'

/** Modal to choose existing images from the library (or upload new ones). */
const props = withDefaults(defineProps<{ multiple?: boolean, title?: string }>(), { title: 'انتخاب تصویر' })
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ select: [media: MediaAsset[]] }>()

const page = ref(1)
const q = ref('')
const { data, status, refresh } = useFetch<ApiSuccess<AdminMedia[], PaginationMeta>>('/api/v1/admin/media', {
  query: computed(() => ({ page: page.value, perPage: 24, q: q.value || undefined })),
  immediate: false,
  watch: false,
})
watch(open, (value) => {
  if (value) {
    selected.value = []
    refresh()
  }
})
watch([page, q], () => open.value && refresh())

const selected = ref<MediaAsset[]>([])
function toggle(media: MediaAsset) {
  if (!props.multiple) {
    selected.value = [media]
    return
  }
  selected.value = selected.value.some(m => m.id === media.id)
    ? selected.value.filter(m => m.id !== media.id)
    : [...selected.value, media]
}

async function onUploaded(media: MediaAsset[]) {
  page.value = 1
  await refresh()
  selected.value = props.multiple ? [...selected.value, ...media] : media.slice(0, 1)
}

function confirm() {
  emit('select', selected.value)
  open.value = false
}
</script>

<template>
  <UiModal v-model:open="open" :title="title" class="max-w-3xl!">
    <div class="flex flex-col gap-4">
      <AdminMediaUploader @uploaded="onUploaded" />
      <UiInput v-model.lazy="q" type="search" placeholder="جستجو بر اساس نام یا متن جایگزین" aria-label="جستجو در تصاویر" />
      <UiLoadingState v-if="status === 'pending' && !data" />
      <p v-else-if="!data?.data.length" class="py-8 text-center text-sm text-muted">تصویری پیدا نشد.</p>
      <ul v-else class="grid max-h-[50vh] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4 md:grid-cols-6">
        <li v-for="m in data.data" :key="m.id">
          <button
            type="button"
            class="relative block aspect-square w-full overflow-hidden rounded-md border-2"
            :class="selected.some(s => s.id === m.id) ? 'border-primary' : 'border-transparent'"
            :aria-pressed="selected.some(s => s.id === m.id)"
            :aria-label="m.alt || m.originalName"
            @click="toggle(m)"
          >
            <CatalogMediaImage :media="m" size="thumb" sizes="120px" alt="" class="size-full object-cover" />
            <span v-if="selected.some(s => s.id === m.id)" class="absolute end-1 top-1 grid size-6 place-items-center rounded-full bg-primary text-primary-fg">
              <UiIcon name="check" :size="14" />
            </span>
          </button>
        </li>
      </ul>
      <UiPagination v-if="data?.meta" :page="data.meta.page" :per-page="data.meta.perPage" :total="data.meta.total" @change="p => (page = p)" />
    </div>
    <template #footer>
      <UiButton variant="ghost" @click="open = false">انصراف</UiButton>
      <UiButton :disabled="!selected.length" @click="confirm">
        انتخاب{{ multiple && selected.length ? ` (${formatNumber(selected.length)})` : '' }}
      </UiButton>
    </template>
  </UiModal>
</template>
