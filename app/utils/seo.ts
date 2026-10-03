/** Serializes JSON-LD safely for inline <script> (a "</script>" in product text cannot break out). */
export function toJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

/** Joins description parts and trims to the ~160 characters search results show. */
export function metaDescription(...parts: (string | null | undefined)[]): string {
  const text = parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
  return text.length > 160 ? `${text.slice(0, 157).replace(/\s+\S*$/, '')}…` : text
}
