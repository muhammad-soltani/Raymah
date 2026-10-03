/** Admin panel pages. Hides the UI only — admin APIs check permissions themselves. */
export default defineNuxtRouteMiddleware((to) => {
  const { loggedIn, can } = useAuth()
  if (!loggedIn.value) return navigateTo({ path: '/auth/login', query: { redirect: to.fullPath } })
  if (!can('admin.access')) {
    return abortNavigation(createError({ statusCode: 403, statusMessage: 'Forbidden' }))
  }
})
