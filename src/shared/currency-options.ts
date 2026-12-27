import { COMMON_CURRENCIES } from '@/lib/trkip-format/constants'

export const COMMON_CURRENCY_OPTIONS = Array.from(COMMON_CURRENCIES).sort(
  (left, right) => left.localeCompare(right),
)

/** A person can type a currency in small letters, so "eur" means "EUR". */
export const toCurrencyCode = (currency: string): string =>
  currency.trim().toUpperCase()

// ISO 4217 gives most currencies two decimals. These are the others. Browsers
// have a table too, but their tables differ, for example for the forint and the
// rupiah. A number in a file must mean the same money on each phone.
const OTHER_DECIMALS: ReadonlyMap<string, number> = new Map([
  ...'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF'
    .split(' ')
    .map((code): [string, number] => [code, 0]),
  ...'BHD IQD JOD KWD LYD OMR TND'
    .split(' ')
    .map((code): [string, number] => [code, 3]),
])

export const currencyDecimals = (currency: string): number =>
  OTHER_DECIMALS.get(toCurrencyCode(currency)) ?? 2
