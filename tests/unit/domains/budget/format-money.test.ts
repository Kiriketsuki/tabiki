import { describe, expect, it } from 'vitest'
import { formatMoney, plainAmount } from '@/domains/budget/format-money'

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

describe('a sum without its currency', () => {
  it.each([
    [1316, 'SGD', '1,316'],
    [107.14, 'SGD', '107.14'],
    [0.1 + 0.2, 'EUR', '0.30'],
    [5000.4, 'JPY', '5,000'],
  ])('writes %s %s as %s', (amount, currency, words) => {
    expect(plainAmount(amount, currency)).toBe(words)
  })
})
