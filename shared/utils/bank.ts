import { toEnglishDigits } from './phone'

/** Strips spaces, dashes and Persian digits: "۶۰۳۷-۹۹۷۵ …" → "60379975…". */
export function normalizeDigits(value: string): string {
  return toEnglishDigits(value).replace(/[\s\-‌]/g, '')
}

/** Iranian bank cards are 16 digits and pass the Luhn checksum. */
export function isValidCardNumber(value: string): boolean {
  const digits = normalizeDigits(value)
  if (!/^\d{16}$/.test(digits)) return false
  let sum = 0
  for (let i = 0; i < 16; i++) {
    let d = Number(digits[i])
    if (i % 2 === 0) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 === 0
}

/** "6037997512345678" → "6037 9975 1234 5678" (shown left-to-right). */
export function formatCardNumber(value: string): string {
  return normalizeDigits(value).replace(/(\d{4})(?=\d)/g, '$1 ')
}

/** Sheba (IBAN): IR + 24 digits with a valid ISO 7064 mod-97 checksum. */
export function isValidSheba(value: string): boolean {
  const iban = normalizeDigits(value).toUpperCase()
  if (!/^IR\d{24}$/.test(iban)) return false
  // Move the first four characters to the end; I=18, R=27.
  const numeric = `${iban.slice(4)}1827${iban.slice(2, 4)}`
  let remainder = 0
  for (const ch of numeric) remainder = (remainder * 10 + Number(ch)) % 97
  return remainder === 1
}

export function normalizeSheba(value: string): string {
  return normalizeDigits(value).toUpperCase()
}
