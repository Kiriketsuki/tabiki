import { describe, expect, it } from 'vitest'
import { formatMoney } from '@/domains/budget/format-money'

describe('formatMoney', () => {
  it.each([
    [1716, 'SGD', 'SGD 1,716.00'],
    [50_000, 'JPY', 'JPY 50,000'],
    [-12.5, 'EUR', 'EUR -12.50'],
    [3, 'not a code', 'not a code 3.00'],
  ])('shows %d %s as "%s"', (amount, currency, text) => {
    expect(formatMoney(amount, currency)).toBe(text)
  })
})
