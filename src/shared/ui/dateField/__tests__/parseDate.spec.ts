import { describe, expect, it, vi, afterEach } from 'vitest'
import { format } from 'date-fns'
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
    ['01/02/2026', '2026-02-01'],
  ])('parses %s as %s', (input, expectedIso) => {
    const result = parseDate(input)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(format(result.date, 'yyyy-MM-dd')).toBe(expectedIso)
    }
  })

  it('parses relative date keywords', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-04-15T12:00:00.000Z'))

    const today = parseDate('today')
    const tomorrow = parseDate('tomorrow')
    const plusFive = parseDate('+5d')

    expect(today.ok && format(today.date, 'yyyy-MM-dd')).toBe('2026-04-15')
    expect(tomorrow.ok && format(tomorrow.date, 'yyyy-MM-dd')).toBe(
      '2026-04-16',
    )
    expect(plusFive.ok && format(plusFive.date, 'yyyy-MM-dd')).toBe(
      '2026-04-20',
    )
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
      expect(format(result.date, 'yyyy-MM-dd')).toBe(expectedIso)
    }
  })

  it.each([
    '',
    'banana',
    '2026-15-15',
    '31/02/2026',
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
