/** Loads the cart once the app is interactive (keeps server rendering cache-friendly). */
export default defineNuxtPlugin(() => {
  const { refresh } = useCart()
  onNuxtReady(refresh)
})
