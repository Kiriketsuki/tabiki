import { currencyDecimals } from '@/shared/currency-options'

/** Shows a plain amount, such as the cost of a booking: 240 euros are 240. */
export function formatMoney(amount: number, currency: string): string {
  const digits = currencyDecimals(currency)
  return `${currency} ${amount.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`
}

/** A sum without its currency, with cents only when there are some. */
export function plainAmount(amount: number, currency: string): string {
  const decimals = currencyDecimals(currency)
  const unit = 10 ** decimals
  const digits = Math.round(amount * unit) % unit === 0 ? 0 : decimals
  return amount.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}
