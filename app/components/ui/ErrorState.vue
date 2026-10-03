<script lang="ts" setup>
withDefaults(defineProps<{ title?: string, description?: string }>(), {
  title: 'مشکلی پیش آمد',
  description: 'اطلاعات بارگذاری نشد. لطفاً دوباره تلاش کنید.',
})
defineEmits<{ retry: [] }>()
</script>

<template>
  <div role="alert" class="flex flex-col items-center justify-center gap-3 px-4 py-16 text-center">
    <div class="grid size-16 place-items-center rounded-full bg-danger/10 text-danger">
      <UiIcon name="alert" :size="28" />
    </div>
    <h3 class="text-base">{{ title }}</h3>
    <p class="max-w-sm text-sm text-muted">{{ description }}</p>
    <UiButton variant="secondary" size="sm" class="mt-2" @click="$emit('retry')">تلاش دوباره</UiButton>
  </div>
</template>
