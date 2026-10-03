<script lang="ts" setup>
import type { BlogPostCard } from '#shared/types/content'

withDefaults(defineProps<{ post: BlogPostCard, priority?: boolean, headingLevel?: 'h2' | 'h3' }>(), { headingLevel: 'h2' })
</script>

<template>
  <article class="group relative flex h-full flex-col overflow-hidden rounded-lg border border-border bg-surface transition-shadow hover:shadow-card">
    <div class="aspect-[16/10] overflow-hidden bg-accent/50">
      <CatalogMediaImage
        v-if="post.cover"
        :media="post.cover"
        :priority="priority"
        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
        class="size-full object-cover transition-transform duration-500 group-hover:scale-105"
      />
      <div v-else class="grid size-full place-items-center text-accent-fg/50" aria-hidden="true"><UiIcon name="sparkle" :size="40" /></div>
    </div>
    <div class="flex flex-1 flex-col gap-2 p-4 md:p-5">
      <p class="text-xs text-muted">
        <span v-if="post.category" class="text-primary">{{ post.category.name }} · </span>
        <time :datetime="post.publishedAt">{{ formatDate(post.publishedAt) }}</time>
        · {{ formatNumber(post.readingMinutes) }} دقیقه مطالعه
      </p>
      <component :is="headingLevel" class="text-lg leading-8">
        <NuxtLink :to="`/blog/${post.slug}`" class="after:absolute after:inset-0">{{ post.title }}</NuxtLink>
      </component>
      <p v-if="post.excerpt" class="line-clamp-3 text-sm leading-7 text-muted">{{ post.excerpt }}</p>
    </div>
  </article>
</template>
