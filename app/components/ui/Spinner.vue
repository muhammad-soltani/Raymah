<script lang="ts" setup>
withDefaults(defineProps<{ size?: number, label?: string }>(), { size: 20, label: 'در حال بارگذاری' })
</script>

<template>
  <span role="status" class="inline-flex">
    <svg
      :width="size"
      :height="size"
      viewBox="0 0 24 24"
      fill="none"
      class="animate-spin"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-opacity="0.25" stroke-width="3" />
      <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
    </svg>
    <span class="sr-only">{{ label }}</span>
  </span>
</template>
