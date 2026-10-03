<script lang="ts" setup>
// Built on native <dialog>: focus trapping, Esc to close and inert background come for free.
const props = defineProps<{ title: string }>()
const open = defineModel<boolean>('open', { default: false })

const dialog = ref<HTMLDialogElement>()
const titleId = useId()

watch(open, (value) => {
  if (!dialog.value) return
  if (value && !dialog.value.open) dialog.value.showModal()
  else if (!value && dialog.value.open) dialog.value.close()
})

onMounted(() => {
  if (open.value) dialog.value?.showModal()
})

function onBackdropClick(event: MouseEvent) {
  if (event.target === dialog.value) open.value = false
}
</script>

<template>
  <dialog
    ref="dialog"
    :aria-labelledby="titleId"
    class="m-auto w-[calc(100%-2rem)] max-w-lg rounded-lg border border-border bg-surface p-0 text-text shadow-pop backdrop:bg-black/40 backdrop:backdrop-blur-sm"
    @close="open = false"
    @click="onBackdropClick"
  >
    <div class="p-5 md:p-6">
      <header class="mb-4 flex items-center justify-between gap-4">
        <h2 :id="titleId" class="text-lg">{{ props.title }}</h2>
        <button type="button" class="rounded-md p-1 text-muted hover:bg-surface-muted" aria-label="بستن" @click="open = false">
          <UiIcon name="close" />
        </button>
      </header>
      <slot />
      <footer v-if="$slots.footer" class="mt-6 flex justify-end gap-2">
        <slot name="footer" />
      </footer>
    </div>
  </dialog>
</template>
