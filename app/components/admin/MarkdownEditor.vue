<script lang="ts" setup>
import type { ApiSuccess } from '#shared/types/api'
import type { MediaAsset } from '#shared/types/catalog'

/** Markdown textarea with a small toolbar and a server-rendered preview (identical to the live page). */
const props = withDefaults(defineProps<{ label?: string, rows?: number, error?: string }>(), { label: 'متن', rows: 18 })
const model = defineModel<string>({ required: true })

const textarea = ref<HTMLTextAreaElement>()
const tab = ref<'write' | 'preview'>('write')
const previewHtml = ref('')
const previewing = ref(false)
const pickerOpen = ref(false)
const id = useId()

/** Wraps the selection (or inserts a placeholder) and restores focus/selection. */
function wrap(before: string, after = '', placeholder = '') {
  const el = textarea.value
  if (!el) return
  const { selectionStart: start, selectionEnd: end, value } = el
  const selected = value.slice(start, end) || placeholder
  model.value = value.slice(0, start) + before + selected + after + value.slice(end)
  nextTick(() => {
    el.focus()
    el.setSelectionRange(start + before.length, start + before.length + selected.length)
  })
}

/** Prefixes each selected line (headings, lists, quotes). */
function prefixLines(prefix: string | ((i: number) => string)) {
  const el = textarea.value
  if (!el) return
  const { selectionStart: start, selectionEnd: end, value } = el
  const lineStart = value.lastIndexOf('\n', start - 1) + 1
  const block = value.slice(lineStart, end) || 'متن'
  const replaced = block.split('\n').map((line, i) => (typeof prefix === 'function' ? prefix(i) : prefix) + line).join('\n')
  model.value = value.slice(0, lineStart) + replaced + value.slice(end)
  nextTick(() => el.focus())
}

function insertLink() {
  const url = prompt('آدرس پیوند (مثلاً /products یا https://…):')
  if (url) wrap('[', `](${url})`, 'متن پیوند')
}

function insertImages(media: MediaAsset[]) {
  const text = media.map(m => `![${m.alt ?? ''}](${m.sizes.large.url})`).join('\n\n')
  wrap(`\n\n${text}\n\n`)
}

async function showPreview() {
  tab.value = 'preview'
  previewing.value = true
  try {
    previewHtml.value = (await $fetch<ApiSuccess<{ html: string }>>('/api/v1/admin/markdown-preview', { method: 'POST', body: { content: model.value } })).data.html
  } catch {
    previewHtml.value = '<p>پیش‌نمایش در دسترس نیست.</p>'
  } finally {
    previewing.value = false
  }
}

const tools = [
  { label: 'تیتر', title: 'تیتر بخش', run: () => prefixLines('## ') },
  { label: 'زیرتیتر', title: 'زیرتیتر', run: () => prefixLines('### ') },
  { label: 'B', title: 'پررنگ', run: () => wrap('**', '**', 'متن پررنگ') },
  { label: 'فهرست', title: 'فهرست نقطه‌ای', run: () => prefixLines('- ') },
  { label: '۱.', title: 'فهرست شماره‌دار', run: () => prefixLines(i => `${i + 1}. `) },
  { label: '«»', title: 'نقل‌قول', run: () => prefixLines('> ') },
  { label: 'پیوند', title: 'افزودن پیوند', run: insertLink },
]
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <label :for="id" class="text-sm font-medium">{{ label }}</label>
      <div role="tablist" class="flex rounded-md bg-surface-muted p-0.5 text-xs">
        <button type="button" role="tab" :aria-selected="tab === 'write'" class="rounded-sm px-3 py-1" :class="tab === 'write' && 'bg-surface shadow-card'" @click="tab = 'write'">نوشتن</button>
        <button type="button" role="tab" :aria-selected="tab === 'preview'" class="rounded-sm px-3 py-1" :class="tab === 'preview' && 'bg-surface shadow-card'" @click="showPreview">پیش‌نمایش</button>
      </div>
    </div>

    <div class="overflow-hidden rounded-md border" :class="error ? 'border-danger' : 'border-border'">
      <template v-if="tab === 'write'">
        <div class="flex flex-wrap gap-1 border-b border-border bg-surface-muted/60 p-1.5" role="toolbar" aria-label="ابزار قالب‌بندی">
          <button v-for="t in tools" :key="t.title" type="button" :title="t.title" :aria-label="t.title" class="rounded px-2.5 py-1 text-xs hover:bg-surface" @click="t.run">{{ t.label }}</button>
          <button type="button" title="افزودن تصویر" aria-label="افزودن تصویر" class="rounded px-2.5 py-1 text-xs hover:bg-surface" @click="pickerOpen = true">تصویر</button>
        </div>
        <textarea
          :id="id"
          ref="textarea"
          v-model="model"
          :rows="rows"
          class="block w-full resize-y bg-surface p-3 font-[inherit] text-sm leading-7 focus:outline-none"
          placeholder="متن را بنویسید… برای تیتر از ## و برای پررنگ از **متن** استفاده کنید."
        />
      </template>
      <div v-else class="min-h-60 bg-surface p-4">
        <UiLoadingState v-if="previewing" />
        <!-- Server-rendered with raw HTML disabled. -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div v-else class="prose" v-html="previewHtml" />
      </div>
    </div>
    <p v-if="error" class="text-xs text-danger">{{ error }}</p>
    <p v-else class="text-xs text-muted">قالب Markdown: ## تیتر، **پررنگ**، - فهرست، [پیوند](آدرس)</p>

    <AdminMediaPicker v-model:open="pickerOpen" multiple title="افزودن تصویر به متن" @select="insertImages" />
  </div>
</template>
