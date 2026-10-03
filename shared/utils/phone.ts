const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

/** Converts Persian/Arabic digits to ASCII. */
export function toEnglishDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (d) => {
    const i = PERSIAN_DIGITS.indexOf(d)
    return String(i >= 0 ? i : ARABIC_DIGITS.indexOf(d))
  })
}

/**
 * Normalizes an Iranian mobile number to `09XXXXXXXXX`.
 * Accepts Persian digits, spaces/dashes, and +98 / 0098 / 98 / 9… prefixes.
 * Returns null when the input is not a valid mobile number.
 */
export function normalizeIranianMobile(input: string): string | null {
  let digits = toEnglishDigits(input).replace(/[\s\-()]/g, '')
  if (digits.startsWith('+98')) digits = `0${digits.slice(3)}`
  else if (digits.startsWith('0098')) digits = `0${digits.slice(4)}`
  else if (digits.startsWith('98') && digits.length === 12) digits = `0${digits.slice(2)}`
  else if (digits.startsWith('9') && digits.length === 10) digits = `0${digits}`
  return /^09\d{9}$/.test(digits) ? digits : null
}

/** 09121234567 → 0912***4567, for display in logs and messages. */
export function maskPhone(phone: string): string {
  return phone.length === 11 ? `${phone.slice(0, 4)}***${phone.slice(7)}` : phone
}
