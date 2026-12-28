import { toCurrencyCode } from '@/shared/currency-options'

export interface Cost {
  readonly amount: number
  readonly currency: string
}

/** Shows the cents only when there are some. */
export function priceWords(value: number, currency: string): string {
  // A sum such as 0.3 - 0.1 - 0.2 is not exactly zero.
  const amount = Math.round(value * 1000) / 1000 || 0
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      ...(Number.isInteger(amount) && { maximumFractionDigits: 0 }),
    }).format(amount)
  } catch {
    return `${currency} ${amount}`
  }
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
