import { describe, expect, it } from 'vitest'
import { stopPriceWords } from '@/shared/stop-cost'
import { amountWords, priceWords } from '@/shared/price-words'

const NO_BREAK = '\u00a0'

describe('the one form of a price', () => {
  it.each([
    [240, 'EUR', '€240'],
    [2.5, 'EUR', '€2.50'],
    [1740, 'SGD', 'SGD 1,740'],
    [1716.4, ' sgd', 'SGD 1,716.40'],
    [12, 'USD', 'USD 12'],
    [50_000, 'JPY', 'JPY 50,000'],
    [1.234, 'BHD', 'BHD 1.234'],
    [-12.5, 'EUR', '-€12.50'],
    [0.3 - 0.1 - 0.2, 'EUR', '€0'],
    [3, 'not a code', 'NOT A CODE 3'],
    [3, '', '3'],
  ])('shows %d %s as "%s"', (amount, currency, text) => {
    expect(priceWords(amount, currency).replaceAll(NO_BREAK, ' ')).toBe(text)
  })

  it('reads the small units of a stop', () => {
    expect(stopPriceWords({ amount: 250, currency: 'EUR' })).toBe('€2.50')
    expect(stopPriceWords({ amount: 1200, currency: 'JPY' })).toBe(
      `JPY${NO_BREAK}1,200`,
    )
  })
})

describe('a sum without its currency', () => {
  it.each([
    [1316, 'SGD', '1,316'],
    [107.14, 'SGD', '107.14'],
    [0.1 + 0.2, 'EUR', '0.30'],
    [5000.4, 'JPY', '5,000'],
  ])('writes %s %s as %s', (amount, currency, words) => {
    expect(amountWords(amount, currency)).toBe(words)
  })
})
