<script lang="ts" setup>
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')

function toggle() {
  colorMode.preference = isDark.value ? 'light' : 'dark'
}
</script>

<template>
  <button
    type="button"
    class="grid size-10 place-items-center rounded-md text-muted transition-colors hover:bg-surface-muted hover:text-text"
    :aria-label="isDark ? 'حالت روشن' : 'حالت تاریک'"
    @click="toggle"
  >
    <ClientOnly>
      <UiIcon :name="isDark ? 'sun' : 'moon'" />
      <template #fallback>
        <UiIcon name="moon" />
      </template>
    </ClientOnly>
  </button>
</template>
