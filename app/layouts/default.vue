<template>
  <div class="flex min-h-dvh flex-col">
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:inset-s-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:shadow-pop">
      پرش به محتوای اصلی
    </a>
    <LayoutHeader />
    <main id="main" class="flex-1">
      <slot />
    </main>
    <LayoutFooter />
  </div>
</template>
