<script lang="ts" setup>
import type { IconName } from '~/components/ui/Icon.vue'
import DefaultLayout from './default.vue'

const { displayName, user, can, logout } = useAuth()
const route = useRoute()
const isActive = (to: string) => (to === '/account' ? route.path === '/account' : route.path.startsWith(to))

const links: { to: string, label: string, icon: IconName }[] = [
  { to: '/account', label: 'پیشخوان', icon: 'user' },
  { to: '/account/orders', label: 'سفارش‌ها', icon: 'box' },
  { to: '/account/addresses', label: 'نشانی‌ها', icon: 'pin' },
  { to: '/account/reviews', label: 'نظرات من', icon: 'heart' },
  { to: '/account/profile', label: 'اطلاعات حساب', icon: 'sparkle' },
  { to: '/account/settings', label: 'امنیت و تنظیمات', icon: 'info' },
]
</script>

<template>
  <DefaultLayout>
    <!-- minmax(0,1fr): the scrollable mobile menu must not stretch the column (grid items default to min-width:auto). -->
    <div class="container-page grid grid-cols-[minmax(0,1fr)] gap-6 py-8 md:grid-cols-[16rem_minmax(0,1fr)] md:gap-8 md:py-12">
      <aside class="flex min-w-0 flex-col gap-4">
        <div class="flex items-center gap-3 rounded-lg border border-border bg-surface p-4">
          <div class="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-fg">
            <UiIcon name="user" />
          </div>
          <div class="min-w-0">
            <p class="truncate font-medium">{{ displayName }}</p>
            <p dir="ltr" class="text-end text-xs text-muted">{{ user?.phone }}</p>
          </div>
        </div>

        <nav aria-label="منوی حساب کاربری" class="-mx-4 overflow-x-auto px-4 md:mx-0 md:overflow-visible md:px-0">
          <ul class="flex gap-2 md:flex-col md:gap-1">
            <li v-for="link in links" :key="link.to">
              <NuxtLink
                :to="link.to"
                class="flex items-center gap-2 whitespace-nowrap rounded-md border border-border px-3 py-2 text-sm text-muted transition-colors hover:bg-surface-muted hover:text-text md:border-transparent md:py-2.5"
                :class="isActive(link.to) && '!border-primary/30 !bg-accent !text-accent-fg font-medium'"
                :aria-current="isActive(link.to) ? 'page' : undefined"
              >
                <UiIcon :name="link.icon" :size="18" />
                {{ link.label }}
              </NuxtLink>
            </li>
            <li v-if="can('admin.access')">
              <NuxtLink to="/admin" class="flex items-center gap-2 whitespace-nowrap rounded-md border border-border px-3 py-2 text-sm text-primary hover:bg-surface-muted md:border-transparent md:py-2.5">
                <UiIcon name="chevronLeft" :size="18" />
                پنل مدیریت
              </NuxtLink>
            </li>
            <li>
              <button type="button" class="flex w-full items-center gap-2 whitespace-nowrap rounded-md border border-border px-3 py-2 text-sm text-danger hover:bg-danger/8 md:border-transparent md:py-2.5" @click="logout">
                <UiIcon name="close" :size="18" />
                خروج
              </button>
            </li>
          </ul>
        </nav>
      </aside>

      <div class="min-w-0">
        <slot />
      </div>
    </div>
  </DefaultLayout>
</template>
