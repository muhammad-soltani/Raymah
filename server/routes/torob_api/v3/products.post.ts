import { recordIntegrationStatus } from '~~/server/services/integrations'
import { authorizeTorobRequest, torobProducts, torobRequestSchema } from '~~/server/services/torob'

let lastRecorded = 0

/**
 * Torob product API v3. Torob signs each request (X-Torob-Token); unsigned or foreign requests
 * are refused, and the endpoint answers 404 while the integration is switched off.
 */
export default defineApiHandler(async (event) => {
  await authorizeTorobRequest({
    token: getRequestHeader(event, 'x-torob-token'),
    version: getRequestHeader(event, 'x-torob-token-version'),
  })
  const request = await parseBody(event, torobRequestSchema)
  const response = await torobProducts(request)
  // Shown in admin as "last request from Torob"; written at most once a minute.
  if (Date.now() - lastRecorded > 60_000) {
    lastRecorded = Date.now()
    await recordIntegrationStatus('torob', { lastRequestAt: new Date().toISOString(), lastError: null })
  }
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return response
})
