import { describe, expect, it } from 'vitest'
import { otpVerifySchema } from '../shared/schemas/auth'
import { maskPhone, normalizeIranianMobile } from '../shared/utils/phone'

describe('normalizeIranianMobile', () => {
  it.each([
    ['09121234567', '09121234567'],
    ['۰۹۱۲۱۲۳۴۵۶۷', '09121234567'],
    ['+989121234567', '09121234567'],
    ['00989121234567', '09121234567'],
    ['989121234567', '09121234567'],
    ['9121234567', '09121234567'],
    ['0912 123 4567', '09121234567'],
    ['0912-123-4567', '09121234567'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeIranianMobile(input)).toBe(expected)
  })

  it.each(['', '0912123456', '091212345678', '02112345678', 'abc', '+19121234567'])('rejects %s', (input) => {
    expect(normalizeIranianMobile(input)).toBeNull()
  })

  it('masks the middle digits', () => {
    expect(maskPhone('09121234567')).toBe('0912***4567')
  })
})

describe('otpVerifySchema', () => {
  it('accepts Persian digits in phone and code', () => {
    expect(otpVerifySchema.parse({ phone: '۰۹۱۲۱۲۳۴۵۶۷', code: '۱۲۳۴۵' })).toEqual({ phone: '09121234567', code: '12345' })
  })

  it('rejects malformed codes', () => {
    expect(otpVerifySchema.safeParse({ phone: '09121234567', code: '1234' }).success).toBe(false)
  })
})
