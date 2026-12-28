import { currencyDecimals, toCurrencyCode } from './currency-options'

/**
 * Only a sign that belongs to one currency for a traveller. The dollar and the yen
 * share theirs with others, so they keep their code. Browsers have tables too, but
 * their tables differ, and a price must look the same on each phone.
 */
const CLEAR_SIGNS: ReadonlyMap<string, string> = new Map([
  ['EUR', '€'],
  ['GBP', '£'],
  ['INR', '₹'],
  ['KRW', '₩'],
  ['VND', '₫'],
])

/** The code and the amount stay on one line. */
const NO_BREAK = '\u00a0'

/** An amount without its currency, with cents only when there are some. */
export function amountWords(amount: number, currency: string): string {
  const decimals = currencyDecimals(currency)
  const unit = 10 ** decimals
  // A sum such as 0.3 - 0.1 - 0.2 is not exactly zero.
  const units = Math.round(amount * unit) || 0
  const digits = units % unit === 0 ? 0 : decimals
  return (units / unit).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

/** The currency in front of an amount, and what stands between the two. */
export function currencyMark(currency: string): {
  readonly text: string
  readonly isSign: boolean
} {
  const code = toCurrencyCode(currency)
  const sign = CLEAR_SIGNS.get(code)
  return { text: sign ?? code, isSign: sign !== undefined }
}

/** The one form of a price: `€240`, `€2.50` and `SGD 1,740`. */
export function priceWords(amount: number, currency: string): string {
  const { text, isSign } = currencyMark(currency)
  const words = amountWords(Math.abs(amount), currency)
  const minus = amount < 0 && words !== '0' ? '-' : ''
  const space = isSign || !text ? '' : NO_BREAK
  return `${minus}${text}${space}${words}`
}
