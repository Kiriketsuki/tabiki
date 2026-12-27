import { COMMON_CURRENCIES } from '@/lib/trkip-format/constants'

export const COMMON_CURRENCY_OPTIONS = Array.from(COMMON_CURRENCIES).sort(
  (left, right) => left.localeCompare(right),
)

/** A person can type a currency in small letters, so "eur" means "EUR". */
export const toCurrencyCode = (currency: string): string =>
  currency.trim().toUpperCase()
