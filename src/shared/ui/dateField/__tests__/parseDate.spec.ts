import { describe, expect, it, vi, afterEach } from 'vitest'
import {
  addMonths,
  eachDayOfMonth,
  formatIsoDate,
  formatLongDate,
  formatMonthYear,
  formatShortDate,
  parseIsoDate,
} from '@/shared/date-helpers'
import { parseDate } from '../parseDate'

describe('parseDate', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    ['2026-04-15', '2026-04-15'],
    ['15/04/2026', '2026-04-15'],
    ['04/15/2026', '2026-04-15'],
    ['15 Apr 2026', '2026-04-15'],
    ['Apr 15 2026', '2026-04-15'],
    ['15 apr 2026', '2026-04-15'],
    ['  2   APR   2027  ', '2027-04-02'],
    ['01/02/2026', '2026-02-01'],
    ['1 / 2 / 2026', '2026-02-01'],
    ['001 / 002 / 2026', '2026-02-01'],
    ['2024-02-29', '2024-02-29'],
    ['29/02/2024', '2024-02-29'],
    ['1900-01-01', '1900-01-01'],
    ['2199-12-31', '2199-12-31'],
  ])('parses %s as %s', (input, expectedIso) => {
    const result = parseDate(input)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(formatIsoDate(result.date)).toBe(expectedIso)
    }
  })

  it('parses relative date keywords', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-04-15T12:00:00.000Z'))

    const today = parseDate('today')
    const tomorrow = parseDate('tomorrow')
    const plusFive = parseDate('+5d')

    expect(today.ok && formatIsoDate(today.date)).toBe('2026-04-15')
    expect(tomorrow.ok && formatIsoDate(tomorrow.date)).toBe('2026-04-16')
    expect(plusFive.ok && formatIsoDate(plusFive.date)).toBe('2026-04-20')
  })

  it.each([
    ['15/4', '2026-04-15'],
    ['4/15', '2026-04-15'],
  ])('parses partial date %s using the current year', (input, expectedIso) => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-10T12:00:00.000Z'))

    const result = parseDate(input)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(formatIsoDate(result.date)).toBe(expectedIso)
    }
  })

  it('uses yearFrom for partial slash dates', () => {
    const result = parseDate('18/5', new Date(2031, 4, 10))
    expect(result.ok && formatIsoDate(result.date)).toBe('2031-05-18')

    const spaced = parseDate('18 /5', new Date(2031, 4, 10))
    expect(spaced.ok && formatIsoDate(spaced.date)).toBe('2031-05-18')
  })

  it.each([
    '',
    'banana',
    '2026-15-15',
    '2025-02-29',
    '2027-02-30',
    '31/02/2026',
    '31 Apr 2026',
    'Apr 31 2026',
    '2026-4-5',
    // Far from any trip, and the first one is no date at all.
    '+123456789d',
    '+99999d',
    '0027-05-10',
    '1899-12-31',
    '2200-01-01',
  ])('rejects invalid input %s', (input) => {
    expect(parseDate(input)).toEqual({ ok: false })
  })
})

describe('date-helpers', () => {
  it('formats short, long, and month-year dates in English', () => {
    const day = parseIsoDate('2026-04-15')!
    expect(formatShortDate(day)).toBe('Wed 15 Apr 2026')
    expect(formatMonthYear(day)).toBe('April 2026')
    expect(formatLongDate(day)).toBe('Wednesday, 15 April 2026')
  })

  it('clamps month-end days when adding months', () => {
    const jan31 = parseIsoDate('2026-01-31')!
    expect(formatIsoDate(addMonths(jan31, 1))).toBe('2026-02-28')
    const leapJan31 = parseIsoDate('2024-01-31')!
    expect(formatIsoDate(addMonths(leapJan31, 1))).toBe('2024-02-29')
  })

  it('lists every day of a leap and non-leap February', () => {
    expect(eachDayOfMonth(parseIsoDate('2024-02-01')!)).toHaveLength(29)
    expect(eachDayOfMonth(parseIsoDate('2025-02-01')!)).toHaveLength(28)
  })

  it('rejects year 0000 in parseIsoDate and pads years below 1000', () => {
    expect(parseIsoDate('0000-01-01')).toBeNull()
    const early = parseIsoDate('0500-04-15')!
    expect(formatIsoDate(early)).toBe('0500-04-15')
    expect(formatShortDate(early)).toContain('0500')
    expect(formatMonthYear(early)).toBe('April 0500')
    expect(formatLongDate(early)).toContain('0500')
  })
})
