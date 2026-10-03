<script lang="ts" setup>
defineOptions({ inheritAttrs: false })

const props = defineProps<{
  label?: string
  hint?: string
  error?: string
}>()

const model = defineModel<string>()
const id = useId()
const describedBy = computed(() => props.error ? `${id}-error` : props.hint ? `${id}-hint` : undefined)
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label v-if="label" :for="id" class="text-sm font-medium text-text">{{ label }}</label>
    <textarea
      :id="id"
      v-model="model"
      rows="4"
      v-bind="$attrs"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="describedBy"
      class="w-full rounded-md border bg-surface px-3 py-2.5 text-sm text-text placeholder:text-muted transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
      :class="error ? 'border-danger' : 'border-border'"
    />
    <p v-if="error" :id="`${id}-error`" class="text-xs text-danger">{{ error }}</p>
    <p v-else-if="hint" :id="`${id}-hint`" class="text-xs text-muted">{{ hint }}</p>
  </div>
</template>
