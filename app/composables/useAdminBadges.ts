import type { ApiSuccess } from '#shared/types/api'

interface Badges {
  ordersToProcess: number
  cardReviews: number
  pendingReviews: number
  newMessages: number
}

/** Counts of items waiting for an admin (sidebar badges). Shared state; call refresh() after acting. */
export function useAdminBadges() {
  const badges = useState<Badges | null>('admin-badges', () => null)

  async function refresh() {
    try {
      badges.value = (await $fetch<ApiSuccess<Badges>>('/api/v1/admin/badges')).data
    } catch {
      // Badges are a convenience; ignore failures.
    }
  }

  return { badges, refresh }
}
