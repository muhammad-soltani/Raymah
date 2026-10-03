import type { MaybeRefOrGetter } from 'vue'

interface SeoPageOptions {
  title: MaybeRefOrGetter<string>
  description?: MaybeRefOrGetter<string | null | undefined>
  /** Path for the canonical URL (defaults to the current path without query). */
  canonicalPath?: MaybeRefOrGetter<string>
  image?: MaybeRefOrGetter<string | null | undefined>
  noindex?: MaybeRefOrGetter<boolean>
  type?: 'website' | 'article' | 'product'
}

/** Title, description, canonical URL, Open Graph and robots for a page. */
export function useSeoPage(options: SeoPageOptions) {
  const route = useRoute()
  const store = useStoreConfig()
  const appUrl = useRuntimeConfig().public.appUrl

  const canonical = computed(() => new URL(toValue(options.canonicalPath) ?? route.path, appUrl).href)
  const description = computed(() => toValue(options.description) || store.value.seo.defaultDescription)
  const image = computed(() => {
    const src = toValue(options.image) || store.value.logo
    return new URL(src, appUrl).href
  })

  useSeoMeta({
    title: () => toValue(options.title),
    description,
    ogTitle: () => toValue(options.title),
    ogDescription: description,
    ogUrl: canonical,
    ogImage: image,
    ogType: (options.type === 'product' ? 'website' : options.type) ?? 'website',
    robots: () => (toValue(options.noindex) ? 'noindex, follow' : 'index, follow'),
  })
  useHead({ link: [{ rel: 'canonical', href: canonical }] })
}
