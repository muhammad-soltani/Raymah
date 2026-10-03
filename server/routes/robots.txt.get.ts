import { renderRobots } from '~~/server/services/seo'

export default defineEventHandler((event) => {
  setResponseHeaders(event, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' })
  return renderRobots(useAppContext().appUrl)
})
