<script lang="ts" setup>
import type { MediaAsset } from '#shared/types/catalog'

const props = defineProps<{ images: MediaAsset[], name: string }>()
const active = ref(0)
const current = computed(() => props.images[active.value])
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="aspect-square overflow-hidden rounded-xl border border-border bg-surface-muted">
      <CatalogMediaImage
        v-if="current"
        :key="current.id"
        :media="current"
        size="large"
        sizes="(min-width: 1024px) 50vw, 100vw"
        :alt="current.alt ?? name"
        :priority="active === 0"
        class="size-full object-cover"
      />
      <div v-else class="grid size-full place-items-center text-muted/50" aria-hidden="true">
        <UiIcon name="box" :size="64" />
      </div>
    </div>
    <ul v-if="images.length > 1" class="flex gap-2 overflow-x-auto pb-1" aria-label="تصاویر محصول">
      <li v-for="(img, i) in images" :key="img.id" class="shrink-0">
        <button
          type="button"
          class="size-18 overflow-hidden rounded-md border-2 transition-colors md:size-20"
          :class="i === active ? 'border-primary' : 'border-transparent opacity-70 hover:opacity-100'"
          :aria-label="`نمایش تصویر ${formatNumber(i + 1)}`"
          :aria-current="i === active ? 'true' : undefined"
          @click="active = i"
        >
          <CatalogMediaImage :media="img" size="thumb" sizes="80px" alt="" class="size-full object-cover" />
        </button>
      </li>
    </ul>
  </div>
</template>
