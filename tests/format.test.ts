import { describe, expect, it } from 'vitest'
import { formatPrice, rialToToman } from '../shared/utils/format'

describe('price formatting', () => {
  it('converts rial to toman, dropping sub-toman remainders', () => {
    expect(rialToToman(1_250_000)).toBe(125_000)
    expect(rialToToman(19)).toBe(1)
  })

  it('formats toman with Persian digits', () => {
    expect(formatPrice(1_250_000)).toBe('۱۲۵٬۰۰۰ تومان')
  })
})
