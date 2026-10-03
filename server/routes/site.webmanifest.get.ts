/** Web app manifest ("Add to home screen"), built from the store settings so a rebrand needs no code change. */
export default defineEventHandler(async (event) => {
  const store = await getStoreConfig()
  setResponseHeaders(event, { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' })
  return {
    name: store.name,
    short_name: store.name,
    description: store.seo.defaultDescription,
    lang: store.locale,
    dir: store.direction,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: store.theme.primaryColor,
    background_color: '#fdf8f7',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
})
