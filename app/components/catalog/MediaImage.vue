<script lang="ts" setup>
import type { MediaAsset, MediaSizeName } from '#shared/types/catalog'

/**
 * Responsive image from a media asset. `srcset` lists every stored size and `sizes`
 * tells the browser how wide it renders, so phones never download the 1600px file.
 */
const props = withDefaults(defineProps<{
  media: MediaAsset
  /** Size used as the fallback `src`. */
  size?: MediaSizeName
  sizes?: string
  alt?: string
  /** Above-the-fold images: load eagerly with high priority (helps LCP). */
  priority?: boolean
}>(), { size: 'card', sizes: '(min-width: 1024px) 25vw, 50vw' })

const srcset = computed(() => {
  const s = props.media.sizes
  // De-duplicate widths (small originals produce identical sizes).
  const seen = new Set<number>()
  return [s.thumb, s.card, s.large].filter(x => !seen.has(x.width) && seen.add(x.width))
    .map(x => `${x.url} ${x.width}w`).join(', ')
})
const fallback = computed(() => props.media.sizes[props.size])
</script>

<template>
  <img
    :src="fallback.url"
    :srcset="srcset"
    :sizes="sizes"
    :width="fallback.width"
    :height="fallback.height"
    :alt="alt ?? media.alt ?? ''"
    :loading="priority ? 'eager' : 'lazy'"
    :fetchpriority="priority ? 'high' : undefined"
    decoding="async"
  >
</template>
