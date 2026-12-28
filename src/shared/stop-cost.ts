import type { Cost } from '@/lib/trkip-format'
import { currencyDecimals, toCurrencyCode } from './currency-options'
import { priceWords } from './price-words'

// The cost of a stop is in minor units, in the trip file and in the database:
// 2000 with EUR is 20.00 euros, and 2000 with JPY is 2000 yen. Only the screens
// convert. The cost of a booking is a plain amount and does not belong here.

/** The price as each screen shows it, for example `€2.50`. */
export const stopPriceWords = ({ amount, currency }: Cost): string =>
  priceWords(amount / 10 ** currencyDecimals(currency), currency)

/** The amount as a person types it, for example "20.00". */
export function costAmountText({ amount, currency }: Cost): string {
  const digits = currencyDecimals(currency)
  return (amount / 10 ** digits).toFixed(digits)
}

/** Turns a typed amount into minor units. Null when it has too many decimals. */
export function toMinorUnits(amount: number, currency: string): number | null {
  const digits = currencyDecimals(currency)
  if (Number(amount.toFixed(digits)) !== amount) return null
  return Math.round(amount * 10 ** digits)
}

/** What to tell a person who typed too many decimals. */
export function decimalsAdvice(currency: string): string {
  const code = toCurrencyCode(currency)
  const digits = currencyDecimals(code)
  return digits === 0
    ? `${code} has no decimals. Write a whole number.`
    : `Write at most ${digits} decimals for ${code}.`
}

/** The step of a number field: 0.01 for euros and 1 for yen. */
export const costStep = (currency: string): string =>
  (1 / 10 ** currencyDecimals(currency)).toFixed(currencyDecimals(currency))
