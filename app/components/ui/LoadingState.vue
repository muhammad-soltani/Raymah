<script lang="ts" setup>
withDefaults(defineProps<{ label?: string }>(), { label: 'در حال بارگذاری…' })
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-3 py-16 text-muted">
    <UiSpinner :size="28" class="text-primary" :label="label" />
    <p class="text-sm">{{ label }}</p>
  </div>
</template>
