<script lang="ts" setup>
const { toasts, dismiss } = useToast()

const toneClass = {
  success: 'border-s-success',
  danger: 'border-s-danger',
  info: 'border-s-info',
}
</script>

<template>
  <div aria-live="polite" class="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2 md:inset-x-auto md:inset-s-6 md:items-start">
    <TransitionGroup
      enter-from-class="opacity-0 translate-y-2"
      leave-to-class="opacity-0"
      enter-active-class="transition duration-200"
      leave-active-class="transition duration-150"
    >
      <div
        v-for="toast in toasts"
        :key="toast.id"
        :role="toast.tone === 'danger' ? 'alert' : 'status'"
        class="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-md border border-border border-s-4 bg-surface px-4 py-3 text-sm shadow-pop"
        :class="toneClass[toast.tone]"
      >
        <span class="flex-1">{{ toast.message }}</span>
        <button type="button" class="text-muted hover:text-text" aria-label="بستن" @click="dismiss(toast.id)">
          <UiIcon name="close" :size="16" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
