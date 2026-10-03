<script lang="ts" setup>
const store = useStoreConfig()
const { loggedIn, user } = useAuth()
const { count: cartCount } = useCart()
const menuOpen = ref(false)

const route = useRoute()
watch(() => route.fullPath, () => (menuOpen.value = false))

const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
function search() {
  const q = query.value.trim()
  navigateTo({ path: '/products', query: q ? { q } : {} })
}
</script>

<template>
  <header class="sticky top-0 z-40 border-b border-border bg-bg/85 backdrop-blur-md">
    <div class="container-page flex h-16 items-center gap-4 md:h-20">
      <button
        type="button"
        class="grid size-10 place-items-center rounded-md text-text hover:bg-surface-muted md:hidden"
        :aria-expanded="menuOpen"
        aria-controls="mobile-menu"
        :aria-label="menuOpen ? 'بستن منو' : 'باز کردن منو'"
        @click="menuOpen = !menuOpen"
      >
        <UiIcon :name="menuOpen ? 'close' : 'menu'" />
      </button>

      <NuxtLink to="/" class="flex items-center gap-3" :aria-label="`${store.name} — صفحه اصلی`">
        <img :src="store.logoSmall" alt="" width="44" height="44" class="size-10 rounded-md object-cover md:size-11">
        <span class="text-lg font-bold text-primary md:text-xl">{{ store.name }}</span>
      </NuxtLink>

      <nav aria-label="منوی اصلی" class="ms-6 hidden md:block">
        <ul class="flex items-center gap-1">
          <li v-for="item in mainNav" :key="item.to">
            <NuxtLink
              :to="item.to"
              class="rounded-md px-3 py-2 text-sm text-muted transition-colors hover:text-text"
              active-class="!text-primary font-medium"
              :exact="item.to === '/'"
            >
              {{ item.label }}
            </NuxtLink>
          </li>
        </ul>
      </nav>

      <form role="search" action="/products" method="get" class="relative ms-auto hidden w-56 lg:block xl:w-64" @submit.prevent="search">
        <label for="header-search" class="sr-only">جستجوی محصولات</label>
        <input
          id="header-search"
          v-model="query"
          name="q"
          type="search"
          placeholder="جستجو…"
          class="h-10 w-full rounded-full border border-border bg-surface pe-3 ps-10 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
        >
        <button type="submit" class="absolute inset-y-0 start-0 grid w-10 place-items-center text-muted" aria-label="جستجو">
          <UiIcon name="search" :size="18" />
        </button>
      </form>

      <div class="ms-auto flex items-center gap-1 lg:ms-2">
        <NuxtLink to="/products" class="grid size-10 place-items-center rounded-md text-muted hover:bg-surface-muted hover:text-text lg:hidden" aria-label="جستجوی محصولات">
          <UiIcon name="search" />
        </NuxtLink>
        <LayoutThemeToggle />
        <NuxtLink
          v-if="loggedIn"
          to="/account"
          class="flex h-10 items-center gap-2 rounded-md px-2.5 text-muted hover:bg-surface-muted hover:text-text"
          aria-label="حساب کاربری"
        >
          <UiIcon name="user" />
          <span class="hidden max-w-28 truncate text-sm lg:inline">{{ user?.firstName || 'حساب من' }}</span>
        </NuxtLink>
        <NuxtLink
          v-else
          to="/auth/login"
          class="flex h-10 items-center gap-2 rounded-md px-2.5 text-muted hover:bg-surface-muted hover:text-text"
          aria-label="ورود یا ثبت‌نام"
        >
          <UiIcon name="user" />
          <span class="hidden text-sm lg:inline">ورود | ثبت‌نام</span>
        </NuxtLink>
        <NuxtLink
          to="/cart"
          class="relative grid size-10 place-items-center rounded-md text-muted hover:bg-surface-muted hover:text-text"
          :aria-label="cartCount ? `سبد خرید، ${formatNumber(cartCount)} کالا` : 'سبد خرید'"
        >
          <UiIcon name="cart" />
          <ClientOnly>
            <span
              v-if="cartCount"
              class="absolute -top-0.5 end-0 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-fg"
              aria-hidden="true"
            >{{ formatNumber(cartCount) }}</span>
          </ClientOnly>
        </NuxtLink>
      </div>
    </div>

    <nav v-show="menuOpen" id="mobile-menu" aria-label="منوی موبایل" class="border-t border-border bg-bg md:hidden">
      <ul class="container-page flex flex-col py-2">
        <li v-for="item in mainNav" :key="item.to">
          <NuxtLink
            :to="item.to"
            class="block rounded-md px-3 py-3 text-base text-text hover:bg-surface-muted"
            active-class="!text-primary font-medium"
          >
            {{ item.label }}
          </NuxtLink>
        </li>
      </ul>
    </nav>
  </header>
</template>
