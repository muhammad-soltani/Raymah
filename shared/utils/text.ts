import { toEnglishDigits } from './phone'

/**
 * Normalizes Persian text so search matches regardless of keyboard:
 * Arabic ي/ك → Persian ی/ک, removes diacritics and tatweel, unifies spaces/ZWNJ,
 * converts digits to ASCII, and lowercases Latin.
 */
export function normalizeForSearch(text: string): string {
  return toEnglishDigits(text)
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ۀة]/g, 'ه')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ً-ٰٟـ]/g, '') // diacritics + tatweel
    .replace(/[‌‍\s]+/g, ' ') // ZWNJ / ZWJ / whitespace → single space
    .toLowerCase()
    .trim()
}

/**
 * URL slug that keeps Persian letters (search engines index them well in Iran):
 * "کیف دوشی کتان" → "کیف-دوشی-کتان", "Tote Bag 2" → "tote-bag-2".
 */
export function slugify(text: string): string {
  // Lighter than search normalization: keeps آ/أ so URLs read naturally («آموزش», not «اموزش»).
  return toEnglishDigits(text)
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ً-ٰٟـ]/g, '')
    .toLowerCase()
    .trim()
    // Letters and digits only — drops punctuation such as ، ؛ ؟ « » which breaks links.
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
}

export const SLUG_PATTERN = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u
