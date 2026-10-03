import { describe, expect, it } from 'vitest'
import { normalizeForSearch, SLUG_PATTERN, slugify } from '../shared/utils/text'

describe('slugify', () => {
  it.each([
    ['کیف دوشی کتان', 'کیف-دوشی-کتان'],
    ['چطور کیف پارچه‌ای را بشوییم؟', 'چطور-کیف-پارچه-ای-را-بشوییم'],
    ['آموزش «دوخت»، قدم ۱', 'آموزش-دوخت-قدم-1'],
    ['Tote Bag 2!', 'tote-bag-2'],
    ['كيف عربي', 'کیف-عربی'],
  ])('%s → %s', (input, expected) => {
    const slug = slugify(input)
    expect(slug).toBe(expected)
    expect(SLUG_PATTERN.test(slug)).toBe(true)
  })

  it('rejects punctuation in hand-written slugs', () => {
    expect(SLUG_PATTERN.test('سلام؟')).toBe(false)
    expect(SLUG_PATTERN.test('a--b')).toBe(false)
  })
})

describe('normalizeForSearch', () => {
  it('unifies Arabic/Persian letters, digits and ZWNJ', () => {
    expect(normalizeForSearch('كيف‌ها ۱۲')).toBe('کیف ها 12')
  })
})
