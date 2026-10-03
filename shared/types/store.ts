/**
 * Store branding/configuration model. Core code reads this shape only —
 * never a specific store's values.
 */
export interface StoreConfig {
  name: string
  nameEn: string
  tagline: string
  logo: string
  /** Small version of the logo (header, footer, admin), ~96px. */
  logoSmall: string
  favicon: string
  locale: string
  direction: 'rtl' | 'ltr'
  theme: {
    primaryColor: string
    secondaryColor: string
    accentColor: string
  }
  contact: {
    phone: string
    email: string
    address: string
  }
  social: {
    eitaa: string
    instagram: string
    telegram: string
    website: string
  }
  seo: {
    defaultTitle: string
    defaultDescription: string
  }
  /** Flat shipping fee (Rial); free when the subtotal reaches `freeOver` (null = never). */
  shipping: {
    flatFee: number
    freeOver: number | null
  }
}

/** Subset of store config that is safe to send to the browser. */
export type PublicStoreConfig = StoreConfig
