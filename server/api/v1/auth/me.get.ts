/** Current user, or null when signed out. */
export default defineApiHandler(async (event) => {
  const auth = await getAuth(event)
  return ok(auth?.user ?? null)
})
