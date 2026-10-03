import { describe, expect, it } from 'vitest'
import { contrastRatio } from '../shared/utils/color'
import { addDaysIso, isoToJalali, jalaliMonthLength, jalaliToIso, parseJalali, tehranToday, toGregorian, toJalali } from '../shared/utils/jalali'

describe('jalali conversion', () => {
  it.each([
    ['2021-03-21', 1400, 1, 1],
    ['2026-10-03', 1405, 7, 11],
    ['2025-03-20', 1403, 12, 30], // 1403 is a leap year
    ['2024-03-19', 1402, 12, 29],
    ['2000-01-01', 1378, 10, 11],
  ])('%s ↔ %i/%i/%i', (iso, jy, jm, jd) => {
    expect(isoToJalali(iso)).toEqual({ jy, jm, jd })
    expect(jalaliToIso({ jy, jm, jd })).toBe(iso)
  })

  it('round-trips every day for several years', () => {
    let iso = '2019-01-01'
    for (let i = 0; i < 365 * 8; i++) {
      expect(jalaliToIso(isoToJalali(iso))).toBe(iso)
      iso = addDaysIso(iso, 1)
    }
  })

  it('knows month lengths and agrees with Intl', () => {
    expect(jalaliMonthLength(1403, 12)).toBe(30)
    expect(jalaliMonthLength(1404, 12)).toBe(29)
    expect(jalaliMonthLength(1404, 7)).toBe(30)
    const intl = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' })
    const parts = intl.formatToParts(new Date('2023-08-15T12:00:00Z'))
    const get = (t: string) => Number(parts.find(p => p.type === t)!.value)
    expect(toJalali(2023, 8, 15)).toEqual({ jy: get('year'), jm: get('month'), jd: get('day') })
    expect(toGregorian(1402, 5, 24)).toEqual({ gy: 2023, gm: 8, gd: 15 })
  })

  it('parses typed Jalali dates', () => {
    expect(parseJalali('۱۴۰۵/۰۷/۱۱')).toEqual({ jy: 1405, jm: 7, jd: 11 })
    expect(parseJalali('1405-7-1')).toEqual({ jy: 1405, jm: 7, jd: 1 })
    expect(parseJalali('1404/12/30')).toBeNull() // not a leap year
    expect(parseJalali('hello')).toBeNull()
  })

  it('uses the Tehran calendar day', () => {
    // 21:00 UTC is already the next day in Tehran (UTC+3:30).
    expect(tehranToday(new Date('2026-10-02T21:00:00Z'))).toBe('2026-10-03')
  })
})

describe('contrast', () => {
  it('computes WCAG ratios', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0)
    expect(contrastRatio('#a85d68', '#ffffff')).toBeGreaterThan(4.5)
    expect(contrastRatio('#f4d9dc', '#ffffff')).toBeLessThan(2)
  })
})
