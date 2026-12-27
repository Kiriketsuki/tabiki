import { describe, expect, it } from 'vitest'
import { costAmountText, costStep, toMinorUnits } from '@/shared/stop-cost'

describe('The cost of a stop', () => {
  // The rupiah and the forint have two decimals in ISO 4217. Some browsers show
  // them with none, so the app must not ask the browser.
  it.each([
    [2000, 'EUR', '20.00', 20, '0.01'],
    [5, 'EUR', '0.05', 0.05, '0.01'],
    [2000, 'JPY', '2000', 2000, '1'],
    [1234, 'BHD', '1.234', 1.234, '0.001'],
    [5_000_000, 'IDR', '50000.00', 50_000, '0.01'],
    [150_000, 'HUF', '1500.00', 1500, '0.01'],
    [2000, ' eur', '20.00', 20, '0.01'],
    [2000, 'XXX', '20.00', 20, '0.01'],
  ])('%d %s reads "%s"', (minor, currency, text, typed, step) => {
    expect(costAmountText({ amount: minor, currency })).toBe(text)
    expect(toMinorUnits(typed, currency)).toBe(minor)
    expect(costStep(currency)).toBe(step)
  })

  it('gets back each amount up to 100 euros', () => {
    for (let cents = 0; cents <= 10_000; cents += 1) {
      const text = costAmountText({ amount: cents, currency: 'EUR' })
      expect(toMinorUnits(Number(text), 'EUR')).toBe(cents)
    }
  })

  it('refuses more decimals than the currency has', () => {
    expect(toMinorUnits(0.5, 'JPY')).toBeNull()
    expect(toMinorUnits(20.001, 'EUR')).toBeNull()
  })
})
