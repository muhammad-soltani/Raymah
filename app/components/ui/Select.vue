<script lang="ts" setup>
defineOptions({ inheritAttrs: false })

const props = defineProps<{
  options: { value: string | number, label: string }[]
  label?: string
  placeholder?: string
  error?: string
}>()

const model = defineModel<string | number>()
const id = useId()
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label v-if="label" :for="id" class="text-sm font-medium text-text">{{ label }}</label>
    <select
      :id="id"
      v-model="model"
      v-bind="$attrs"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="error ? `${id}-error` : undefined"
      class="h-11 w-full rounded-md border bg-surface px-3 text-sm text-text focus:outline-none focus:ring-2 focus:ring-ring"
      :class="error ? 'border-danger' : 'border-border'"
    >
      <option v-if="placeholder" value="" disabled>{{ placeholder }}</option>
      <option v-for="opt in props.options" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
    </select>
    <p v-if="error" :id="`${id}-error`" class="text-xs text-danger">{{ error }}</p>
  </div>
</template>
