/** On HTTPS requests, tell browsers to keep using HTTPS for a year (HSTS). Ignored over plain HTTP. */
export default defineEventHandler((event) => {
  if (isHttpsRequest(event)) {
    setResponseHeader(event, 'Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
})
