<script lang="ts" setup>
import type { ProductCardData } from '#shared/types/catalog'

defineProps<{ product: ProductCardData, priority?: boolean }>()
</script>

<template>
  <article class="group relative flex h-full flex-col overflow-hidden rounded-lg border border-border bg-surface transition-shadow hover:shadow-card">
    <div class="relative aspect-square overflow-hidden bg-surface-muted">
      <CatalogMediaImage
        v-if="product.image"
        :media="product.image"
        :alt="product.image.alt ?? product.name"
        :priority="priority"
        sizes="(min-width: 1280px) 300px, (min-width: 768px) 33vw, 50vw"
        class="size-full object-cover transition-transform duration-500 group-hover:scale-105"
      />
      <div v-else class="grid size-full place-items-center text-muted/60" aria-hidden="true">
        <UiIcon name="box" :size="40" />
      </div>
      <UiBadge v-if="!product.inStock" tone="neutral" class="absolute start-2 top-2 bg-surface/90">ناموجود</UiBadge>
    </div>
    <div class="flex flex-1 flex-col gap-2 p-3 md:p-4">
      <h3 class="line-clamp-2 text-sm font-medium leading-6 md:text-base">
        <!-- The link covers the whole card; one focusable element per card. -->
        <NuxtLink :to="`/products/${product.slug}`" class="after:absolute after:inset-0 focus-visible:outline-none">
          {{ product.name }}
        </NuxtLink>
      </h3>
      <CatalogProductPrice class="mt-auto" :price="product.price" :compare-at-price="product.compareAtPrice" :from="product.hasVariants" />
    </div>
  </article>
</template>
