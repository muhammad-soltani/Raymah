/** Resolves the signed-in user during SSR so the first render is already correct. */
export default defineNuxtPlugin(async () => {
  await useAuth().refresh()
})
