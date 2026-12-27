import { currencyDecimals } from '@/shared/currency-options'

/** Shows a plain amount, such as the cost of a booking: 240 euros are 240. */
export function formatMoney(amount: number, currency: string): string {
  const digits = currencyDecimals(currency)
  return `${currency} ${amount.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`
}
