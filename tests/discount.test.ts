import { describe, expect, it } from 'vitest'
import { discountCodeInputSchema } from '../shared/schemas/admin'
import { describeDiscount, discountAmount, normalizeDiscountCode } from '../shared/utils/discount'

describe('discount math', () => {
  it('takes a percentage of the items, capped by the maximum', () => {
    expect(discountAmount({ type: 'percent', value: 20, maxDiscount: null }, 3_000_000)).toBe(600_000)
    expect(discountAmount({ type: 'percent', value: 20, maxDiscount: 500_000 }, 3_000_000)).toBe(500_000)
  })

  it('never takes more than the items and rounds down to whole Toman', () => {
    expect(discountAmount({ type: 'fixed', value: 2_000_000, maxDiscount: null }, 1_500_000)).toBe(1_500_000)
    expect(discountAmount({ type: 'percent', value: 15, maxDiscount: null }, 1_234_567)).toBe(185_180)
    expect(discountAmount({ type: 'percent', value: 100, maxDiscount: null }, 990_000)).toBe(990_000)
    expect(discountAmount({ type: 'fixed', value: 100_000, maxDiscount: null }, 0)).toBe(0)
  })

  it('normalizes codes and describes them in Persian', () => {
    expect(normalizeDiscountCode('  rayMah-۲۰ ')).toBe('RAYMAH-20')
    expect(describeDiscount({ type: 'percent', value: 20, maxDiscount: 5_000_000 })).toBe('۲۰٪ (حداکثر ۵۰۰٬۰۰۰ تومان)')
    expect(describeDiscount({ type: 'fixed', value: 1_000_000, maxDiscount: null })).toBe('۱۰۰٬۰۰۰ تومان')
  })
})

describe('admin discount form', () => {
  const base = { code: 'summer', type: 'percent', value: 10 } as const

  it('stores amounts in Rial and the code in upper case', () => {
    const parsed = discountCodeInputSchema.parse({ ...base, maxDiscountToman: 50_000, minSubtotalToman: 200_000 })
    expect(parsed).toMatchObject({ code: 'SUMMER', maxDiscountToman: 500_000, minSubtotalToman: 2_000_000, usageLimit: null })
  })

  it('rejects bad percentages, codes and date ranges', () => {
    expect(discountCodeInputSchema.safeParse({ ...base, value: 120 }).success).toBe(false)
    expect(discountCodeInputSchema.safeParse({ ...base, code: 'تخفیف' }).success).toBe(false)
    expect(discountCodeInputSchema.safeParse({ ...base, code: 'AB' }).success).toBe(false)
    expect(discountCodeInputSchema.safeParse({ ...base, startsAt: '2026-10-10T00:00:00+03:30', endsAt: '2026-10-01T00:00:00+03:30' }).success).toBe(false)
    expect(discountCodeInputSchema.safeParse({ ...base, type: 'fixed', value: 50_000 }).success).toBe(true)
  })
})
