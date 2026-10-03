import type { StoreConfig } from './shared/types/store'

/**
 * Default configuration for this deployment's store.
 * Admin-editable values in the `settings` table override these at runtime.
 * To launch another store on this codebase, change this file and /public assets.
 */
export const storeConfig: StoreConfig = {
  name: 'رایماه',
  nameEn: 'Raymah',
  tagline: 'زیبایی در جزئیات',
  logo: '/logo-640.webp',
  logoSmall: '/logo-96.webp',
  favicon: '/favicon.ico',
  locale: 'fa-IR',
  direction: 'rtl',
  theme: {
    primaryColor: '#a85d68',
    secondaryColor: '#7a5560',
    accentColor: '#f4d9dc',
  },
  contact: {
    phone: '',
    email: '',
    address: '',
  },
  social: {
    eitaa: 'https://eitaa.com/Raymah',
    instagram: '',
    telegram: '',
    website: 'https://raymah.ir',
  },
  seo: {
    defaultTitle: 'رایماه | محصولات دست‌دوز',
    defaultDescription: 'رایماه؛ کیف، کوله، جعبه و محصولات پارچه‌ای دست‌دوز با دقت در جزئیات.',
  },
  shipping: {
    flatFee: 800_000, // 80,000 Toman
    freeOver: 30_000_000, // free shipping from 3,000,000 Toman
  },
}
