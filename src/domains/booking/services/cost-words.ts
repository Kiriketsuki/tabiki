import { toCurrencyCode } from '@/shared/currency-options'
import { priceWords } from '@/shared/price-words'

export interface Cost {
  readonly amount: number
  readonly currency: string
}

/** Two currencies have no common sum here, so each one keeps its own amount. */
export function totalWords(
  costs: ReadonlyArray<Cost>,
  fallback: string,
): string {
  const sums = new Map<string, number>()
  for (const { amount, currency } of costs) {
    if (!amount) continue
    // A person can type "eur" in the booking form.
    const code = toCurrencyCode(currency) || toCurrencyCode(fallback)
    sums.set(code, (sums.get(code) ?? 0) + amount)
  }
  if (sums.size === 0) return priceWords(0, toCurrencyCode(fallback))
  return [...sums].map(([code, sum]) => priceWords(sum, code)).join(' + ')
}
