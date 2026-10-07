// https://nuxt.com/docs/api/configuration/nuxt-config
import tailwindcss from '@tailwindcss/vite'
import { storeConfig } from './store.config'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  modules: ['@nuxtjs/color-mode', '@nuxt/fonts'],

  css: ['~/assets/css/main.css'],

  vite: {
    plugins: [tailwindcss()],
  },

  app: {
    head: {
      htmlAttrs: { lang: storeConfig.locale, dir: storeConfig.direction },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      ],
      link: [
        { rel: 'icon', href: storeConfig.favicon, sizes: 'any' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' },
      ],
    },
  },

  colorMode: {
    preference: 'system',
    fallback: 'light',
    classSuffix: '',
    storageKey: 'color-mode',
  },

  fonts: {
    // One variable-weight file per subset (instead of a file per weight), preloaded so text
    // does not reflow when the web font arrives. Fallback metrics are matched to Tahoma, which
    // has Persian glyphs on Windows.
    families: [{ name: 'Vazirmatn', provider: 'google', weights: ['400 700'], subsets: ['arabic', 'latin'], preload: true }],
    defaults: { fallbacks: { 'sans-serif': ['Tahoma', 'Arial'] } },
  },

  // Values here are overridden at runtime by NUXT_* environment variables.
  runtimeConfig: {
    databaseUrl: '',
    authSecret: '',
    runMigrations: true,
    migrationsDir: './server/db/migrations',
    /** Phone that is granted the admin role on startup. */
    adminPhone: '',
    /** Set true behind a reverse proxy so X-Forwarded-For / X-Forwarded-Host are honored. */
    trustProxy: false,
    smsProvider: 'console',
    kavenegarApiKey: '',
    kavenegarOtpTemplate: '',
    kavenegarSender: '',
    /** API key from console.melipayamak.com. */
    melipayamakApiKey: '',
    /** Pattern codes (bodyId) of the approved patterns; texts are in shared/utils/sms-templates.ts. */
    melipayamakOtpBodyId: '',
    melipayamakPatternOrderPaid: '',
    melipayamakPatternOrderShipped: '',
    melipayamakPatternOrderCancelled: '',
    melipayamakPatternCardPaymentRejected: '',
    /** Where uploaded images are stored (a Docker volume in production). */
    uploadDir: './.data/uploads',
    /** "fake" adds the development gateway. Real gateways are enabled by their credentials below. */
    paymentProvider: 'fake',
    zarinpalMerchantId: '',
    zarinpalSandbox: true,
    /** SnappPay: all five are given by SnappPay at onboarding (the base URL differs per merchant). */
    snapppayBaseUrl: '',
    snapppayUsername: '',
    snapppayPassword: '',
    snapppayClientId: '',
    snapppayClientSecret: '',
    /** TorobPay: credentials from the TorobPay merchant panel; the base URL defaults to https://cpg.torobpay.com. */
    torobpayBaseUrl: '',
    torobpayUsername: '',
    torobpayPassword: '',
    torobpayClientId: '',
    torobpayClientSecret: '',
    digipayUsername: '',
    digipayPassword: '',
    digipayClientId: '',
    digipayClientSecret: '',
    digipaySandbox: false,
    /** 11 = DigiPay's universal page (wallet, card, and credit if in the contract). */
    digipayTicketType: 11,
    /** Torob's Ed25519 public key (PEM or base64) from Torob's API v3 document; verifies Torob's requests. */
    torobPublicKey: '',
    /** API token from the Digikala seller panel (seller.digikala.com/api). */
    digikalaApiToken: '',
    /** Only for staging copies served over HTTPS; never in the real shop. */
    allowFakePayments: false,
    public: {
      appUrl: 'http://localhost:8200',
    },
  },

  routeRules: {
    '/**': {
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
        // Everything is self-hosted (fonts included). Inline scripts are Nuxt's own hydration
        // bootstrap; payment gateways are reached by full-page navigation, which CSP does not limit.
        ...(process.env.NODE_ENV === 'production'
          ? { 'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'" }
          : {}),
      },
    },
    // Files in /public keep their names when replaced, so cache for a week (not "immutable").
    ...Object.fromEntries(['/logo-640.webp', '/logo-96.webp', '/logo.jpg', '/favicon.ico', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png'].map(path => [path, {
      headers: { 'Cache-Control': 'public, max-age=604800' },
    }])),
    // Personal / transactional pages: never indexed, never cached by proxies.
    ...Object.fromEntries(['/admin/**', '/account/**', '/auth/**', '/cart', '/checkout', '/payment/**'].map(path => [path, {
      headers: { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'private, no-store' },
    }])),
  },

  nitro: {
    // Pre-compress built JS/CSS/fonts (gzip + brotli) so they are served compressed without CPU cost.
    compressPublicAssets: true,
  },

  typescript: {
    strict: true,
  },
})
