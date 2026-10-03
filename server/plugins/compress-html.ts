import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

const MIN_BYTES = 1024

/**
 * Compresses server-rendered HTML (brotli, else gzip). Static assets are pre-compressed at
 * build time (nitro.compressPublicAssets); a reverse proxy in front may also compress — it
 * will see Content-Encoding already set and pass the body through.
 */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('render:response', (response, { event }) => {
    if (typeof response.body !== 'string' || Buffer.byteLength(response.body) < MIN_BYTES) return
    if (response.headers?.['content-encoding']) return

    const accept = getRequestHeader(event, 'accept-encoding') ?? ''
    let body: Buffer
    let encoding: string
    if (/\bbr\b/.test(accept)) {
      body = brotliCompressSync(response.body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
      encoding = 'br'
    } else if (/\bgzip\b/.test(accept)) {
      body = gzipSync(response.body, { level: 6 })
      encoding = 'gzip'
    } else {
      return
    }

    response.body = body as unknown as string
    response.headers = { ...response.headers, 'content-encoding': encoding, 'vary': 'Accept-Encoding' }
  })
})
