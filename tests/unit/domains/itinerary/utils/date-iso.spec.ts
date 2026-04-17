import { describe, it, expect } from 'vitest'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'

describe('addDaysISO', () => {
  it('adds one day across a month boundary', () => {
    expect(addDaysISO('2024-01-31', 1)).toBe('2024-02-01')
  })

  it('adds one day across a year boundary', () => {
    expect(addDaysISO('2024-12-31', 1)).toBe('2025-01-01')
  })

  it('handles a leap day: Feb 29 + 1 = Mar 1', () => {
    expect(addDaysISO('2024-02-29', 1)).toBe('2024-03-01')
  })

  it('lands on a leap day: Feb 28 + 1 = Feb 29 in a leap year', () => {
    expect(addDaysISO('2024-02-28', 1)).toBe('2024-02-29')
  })

  it('skips a leap day correctly in a non-leap year: Feb 28 + 1 = Mar 1', () => {
    expect(addDaysISO('2023-02-28', 1)).toBe('2023-03-01')
  })

  it('supports negative n (subtract days)', () => {
    expect(addDaysISO('2024-03-01', -1)).toBe('2024-02-29')
  })

  it('supports n = 0 (identity)', () => {
    expect(addDaysISO('2024-07-10', 0)).toBe('2024-07-10')
  })

  it('adds multiple days correctly', () => {
    expect(addDaysISO('2024-01-01', 365)).toBe('2024-12-31') // 2024 is a leap year → 366 days
    expect(addDaysISO('2023-01-01', 365)).toBe('2024-01-01') // 2023 is not a leap year
  })

  it('throws on malformed input', () => {
    expect(() => addDaysISO('not-a-date', 1)).toThrow(TypeError)
    expect(() => addDaysISO('2024/01/01', 1)).toThrow(TypeError)
    expect(() => addDaysISO('', 1)).toThrow(TypeError)
    expect(() => addDaysISO('2024-1-1', 1)).toThrow(TypeError)
  })

  it('throws on non-integer offset', () => {
    expect(() => addDaysISO('2024-01-01', 1.5)).toThrow(TypeError)
    expect(() => addDaysISO('2024-01-01', NaN)).toThrow(TypeError)
    expect(() => addDaysISO('2024-01-01', Infinity)).toThrow(TypeError)
  })
})
