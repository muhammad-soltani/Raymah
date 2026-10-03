<script lang="ts" setup>
import type { IconName } from './Icon.vue'

const props = withDefaults(defineProps<{
  tone?: 'info' | 'success' | 'warning' | 'danger'
  title?: string
}>(), { tone: 'info' })

const styles: Record<string, { cls: string, icon: IconName }> = {
  info: { cls: 'border-info/30 bg-info/8 text-info', icon: 'info' },
  success: { cls: 'border-success/30 bg-success/8 text-success', icon: 'check' },
  warning: { cls: 'border-warning/30 bg-warning/8 text-warning', icon: 'alert' },
  danger: { cls: 'border-danger/30 bg-danger/8 text-danger', icon: 'alert' },
}
const style = computed(() => styles[props.tone]!)
</script>

<template>
  <div :role="tone === 'danger' ? 'alert' : 'status'" class="flex gap-3 rounded-md border p-4 text-sm" :class="style.cls">
    <UiIcon :name="style.icon" class="mt-0.5 shrink-0" />
    <div class="text-text">
      <p v-if="title" class="font-medium">{{ title }}</p>
      <slot />
    </div>
  </div>
</template>
