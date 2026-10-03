import type { ApiSuccess } from '#shared/types/api'
import type { AuthUser } from '#shared/types/auth'
import type { Permission } from '#shared/utils/permissions'

export function useAuth() {
  const user = useState<AuthUser | null>('auth-user', () => null)
  const loggedIn = computed(() => user.value !== null)
  const displayName = computed(() => {
    const u = user.value
    if (!u) return ''
    return [u.firstName, u.lastName].filter(Boolean).join(' ') || u.phone
  })

  /** UI-only check; the server enforces every permission independently. */
  function can(permission: Permission) {
    return user.value?.permissions.includes(permission) ?? false
  }

  /** Reloads the user. During SSR the browser's cookie is forwarded. */
  async function refresh() {
    const fetch = useRequestFetch()
    try {
      const res = await fetch<ApiSuccess<AuthUser | null>>('/api/v1/auth/me')
      user.value = res.data
    } catch {
      user.value = null
    }
  }

  function setUser(value: AuthUser | null) {
    user.value = value
  }

  /** After a successful login: store the user and move the guest cart into the account. */
  async function completeLogin(value: AuthUser) {
    user.value = value
    await useCart().mergeGuest()
  }

  async function logout() {
    try {
      await $fetch('/api/v1/auth/logout', { method: 'POST' })
    } finally {
      user.value = null
      useCart().cart.value = null
      await navigateTo('/')
      await useCart().refresh()
    }
  }

  return { user, loggedIn, displayName, can, refresh, setUser, completeLogin, logout }
}
