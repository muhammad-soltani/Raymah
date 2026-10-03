/** Login/register pages: signed-in users are sent on. */
export default defineNuxtRouteMiddleware((to) => {
  if (useAuth().loggedIn.value) return navigateTo(safeRedirect(to.query.redirect))
})
