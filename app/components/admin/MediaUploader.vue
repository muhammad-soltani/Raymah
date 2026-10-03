<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { MediaAsset } from '#shared/types/catalog'

type UploadResult = { ok: true, filename: string, media: MediaAsset } | { ok: false, filename: string, error: string }

const emit = defineEmits<{ uploaded: [media: MediaAsset[]] }>()
const toast = useToast()

const input = ref<HTMLInputElement>()
const uploading = ref(false)
const dragging = ref(false)

async function upload(files: FileList | File[]) {
  const list = [...files].slice(0, 10)
  if (!list.length) return
  const form = new FormData()
  for (const file of list) form.append('file', file)

  uploading.value = true
  try {
    const res = await $fetch<ApiSuccess<UploadResult[]>>('/api/v1/admin/media', { method: 'POST', body: form })
    reportResults(res.data)
  } catch (error) {
    const data = (error as { data?: ApiSuccess<UploadResult[]> }).data
    if (Array.isArray(data?.data)) reportResults(data.data)
    else toast.error(parseApiError(error).message)
  } finally {
    uploading.value = false
    if (input.value) input.value.value = ''
  }
}

function reportResults(results: UploadResult[]) {
  const ok = results.filter(r => r.ok)
  for (const r of results) if (!r.ok) toast.error(`${r.filename}: ${r.error}`)
  if (ok.length) {
    toast.success(`${formatNumber(ok.length)} تصویر بارگذاری شد.`)
    emit('uploaded', ok.map(r => r.media))
  }
}

function onDrop(event: DragEvent) {
  dragging.value = false
  if (event.dataTransfer?.files) upload(event.dataTransfer.files)
}
</script>

<template>
  <div
    class="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center text-sm transition-colors"
    :class="dragging ? 'border-primary bg-accent/40' : 'border-border'"
    @dragover.prevent="dragging = true"
    @dragleave.prevent="dragging = false"
    @drop.prevent="onDrop"
  >
    <UiSpinner v-if="uploading" class="text-primary" label="در حال بارگذاری" />
    <template v-else>
      <p class="text-muted">تصاویر را اینجا رها کنید یا</p>
      <UiButton size="sm" variant="secondary" @click="input?.click()">انتخاب فایل</UiButton>
      <p class="text-xs text-muted">JPG، PNG یا WebP — حداکثر ۱۰ مگابایت، تا ۱۰ فایل</p>
    </template>
    <input ref="input" type="file" accept="image/jpeg,image/png,image/webp" multiple class="sr-only" tabindex="-1" @change="upload(($event.target as HTMLInputElement).files ?? [])">
  </div>
</template>
