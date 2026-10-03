import { renderSitemap, sitemapEntries } from '~~/server/services/seo'

/** XML sitemap of every public, indexable page (with product images). */
export default defineEventHandler(async (event) => {
  const { appUrl } = useAppContext()
  const xml = renderSitemap(appUrl, await sitemapEntries())
  setResponseHeaders(event, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  })
  return xml
})
