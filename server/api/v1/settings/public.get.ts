/** Public store branding/configuration used to render the storefront. */
export default defineApiHandler(async () => {
  return ok(await getPublicStoreConfig())
})
