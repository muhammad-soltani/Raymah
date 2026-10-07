<script lang="ts" setup>
import type { IconName } from '~/components/ui/Icon.vue'
import type { Permission } from '#shared/utils/permissions'

const store = useStoreConfig()
const { displayName, can, logout } = useAuth()
const menuOpen = ref(false)
const route = useRoute()
watch(() => route.fullPath, () => (menuOpen.value = false))

// Sections not built yet are shown as "coming soon" so the structure is visible.
const sections: { to: string, label: string, icon: IconName, permission: Permission, ready: boolean, badge?: 'ordersToProcess' | 'pendingReviews' | 'newMessages' }[] = [
  { to: '/admin', label: 'پیشخوان', icon: 'info', permission: 'admin.access', ready: true },
  { to: '/admin/products', label: 'محصولات', icon: 'box', permission: 'product.manage', ready: true },
  { to: '/admin/attributes', label: 'ویژگی‌ها', icon: 'sparkle', permission: 'product.manage', ready: true },
  { to: '/admin/categories', label: 'دسته‌بندی‌ها', icon: 'menu', permission: 'category.manage', ready: true },
  { to: '/admin/orders', label: 'سفارش‌ها', icon: 'cart', permission: 'order.view', ready: true, badge: 'ordersToProcess' },
  { to: '/admin/discounts', label: 'کدهای تخفیف', icon: 'sparkle', permission: 'discount.manage', ready: true },
  { to: '/admin/users', label: 'کاربران', icon: 'user', permission: 'user.view', ready: true },
  { to: '/admin/reviews', label: 'نظرات', icon: 'heart', permission: 'review.moderate', ready: true, badge: 'pendingReviews' },
  { to: '/admin/blog', label: 'وبلاگ', icon: 'info', permission: 'blog.manage', ready: true },
  { to: '/admin/pages', label: 'صفحات', icon: 'menu', permission: 'blog.manage', ready: true },
  { to: '/admin/media', label: 'رسانه', icon: 'scissors', permission: 'media.manage', ready: true },
  { to: '/admin/messages', label: 'پیام‌ها', icon: 'mail', permission: 'contact.manage', ready: true, badge: 'newMessages' },
  { to: '/admin/reports', label: 'گزارش‌ها', icon: 'search', permission: 'report.view', ready: true },
  { to: '/admin/roles', label: 'نقش‌ها', icon: 'sparkle', permission: 'role.manage', ready: true },
  { to: '/admin/payments', label: 'روش‌های پرداخت', icon: 'card', permission: 'settings.manage', ready: true },
  { to: '/admin/integrations', label: 'یکپارچه‌سازی', icon: 'link', permission: 'settings.manage', ready: true },
  { to: '/admin/settings', label: 'تنظیمات', icon: 'pin', permission: 'settings.manage', ready: true },
]
const visible = computed(() => sections.filter(s => can(s.permission)))
const { badges, refresh: refreshBadges } = useAdminBadges()
onMounted(refreshBadges)
const isActive = (to: string) => (to === '/admin' ? route.path === '/admin' : route.path.startsWith(to))
</script>

<template>
  <div class="min-h-dvh bg-surface-muted/40 md:grid md:grid-cols-[15rem_1fr]">
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:inset-s-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2">
      پرش به محتوای اصلی
    </a>

    <header class="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-surface px-4 md:hidden">
      <button type="button" class="grid size-10 place-items-center rounded-md hover:bg-surface-muted" :aria-expanded="menuOpen" aria-controls="admin-nav" aria-label="منوی مدیریت" @click="menuOpen = !menuOpen">
        <UiIcon :name="menuOpen ? 'close' : 'menu'" />
      </button>
      <span class="font-bold text-primary">مدیریت {{ store.name }}</span>
    </header>

    <aside
      id="admin-nav"
      class="border-e border-border bg-surface md:sticky md:top-0 md:flex md:h-dvh md:flex-col"
      :class="menuOpen ? 'block' : 'hidden md:flex'"
    >
      <NuxtLink to="/admin" class="hidden h-16 items-center gap-2 border-b border-border px-5 md:flex">
        <img :src="store.logoSmall" alt="" width="32" height="32" class="size-8 rounded-md object-cover">
        <span class="font-bold text-primary">مدیریت {{ store.name }}</span>
      </NuxtLink>
      <nav aria-label="منوی مدیریت" class="flex-1 overflow-y-auto p-3">
        <ul class="flex flex-col gap-0.5">
          <li v-for="s in visible" :key="s.to">
            <NuxtLink
              v-if="s.ready"
              :to="s.to"
              class="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm"
              :class="isActive(s.to) ? 'bg-accent font-medium text-accent-fg' : 'text-muted hover:bg-surface-muted hover:text-text'"
              :aria-current="isActive(s.to) ? 'page' : undefined"
            >
              <UiIcon :name="s.icon" :size="18" />
              {{ s.label }}
              <span
                v-if="s.badge && badges?.[s.badge]"
                class="ms-auto grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-fg"
                :aria-label="`${formatNumber(badges[s.badge])} مورد در انتظار`"
              >{{ formatNumber(badges[s.badge]) }}</span>
            </NuxtLink>
            <span v-else class="flex cursor-not-allowed items-center gap-2.5 rounded-md px-3 py-2 text-sm text-muted/60" aria-disabled="true">
              <UiIcon :name="s.icon" :size="18" />
              {{ s.label }}
              <span class="ms-auto text-[10px]">به‌زودی</span>
            </span>
          </li>
        </ul>
      </nav>
      <div class="border-t border-border p-3 text-sm">
        <p class="truncate px-3 pb-2 text-muted">{{ displayName }}</p>
        <div class="flex items-center gap-1">
          <NuxtLink to="/" class="flex-1 rounded-md px-3 py-2 text-muted hover:bg-surface-muted hover:text-text">مشاهده سایت</NuxtLink>
          <LayoutThemeToggle />
          <button type="button" class="grid size-10 place-items-center rounded-md text-danger hover:bg-danger/8" aria-label="خروج" @click="logout">
            <UiIcon name="close" :size="18" />
          </button>
        </div>
      </div>
    </aside>

    <main id="main" class="min-w-0 p-4 md:p-8">
      <slot />
    </main>
  </div>
</template>
