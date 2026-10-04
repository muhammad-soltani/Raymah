/** Prices are stored as integer Rial; the storefront shows Toman. */
export function rialToToman(rial: number): number {
  return Math.floor(rial / 10)
}

const tomanFormatter = new Intl.NumberFormat('fa-IR')

export function formatPrice(rial: number): string {
  return `${tomanFormatter.format(rialToToman(rial))} تومان`
}

export function formatNumber(value: number): string {
  return tomanFormatter.format(value)
}

// Always Tehran time: the server (often UTC) and the visitor's browser must render the same text.
const jalaliDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Tehran' })
const clockTime = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' })

export function formatDate(date: Date | string): string {
  return jalaliDate.format(typeof date === 'string' ? new Date(date) : date)
}

/** Time of day in Tehran, e.g. «۱۴:۳۰». */
export function formatTime(date: Date | string): string {
  return clockTime.format(typeof date === 'string' ? new Date(date) : date)
}

export function jalaliYear(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric' }).format(date)
}

/** Compact Toman for chart axes and tiles: 12,500,000 Toman → "۱۲٫۵ میلیون". */
export function formatTomanCompact(rial: number): string {
  const toman = rialToToman(rial)
  const fmt = (n: number) => new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 }).format(n)
  if (toman >= 1e9) return `${fmt(toman / 1e9)} میلیارد`
  if (toman >= 1e6) return `${fmt(toman / 1e6)} میلیون`
  if (toman >= 1e3) return `${fmt(toman / 1e3)} هزار`
  return fmt(toman)
}

/** Jalali "۱۱ مهر" for an ISO date (chart axes, compact lists). */
export function formatDayMonth(iso: string): string {
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`))
}
