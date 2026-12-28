/** Without a sign from the phone, a new trip counts in dollars. */
const FALLBACK = 'USD'

/** The regions of each currency that Tabiki knows. The dollar is the fallback. */
const REGIONS: Readonly<Record<string, string>> = {
  AED: 'AE',
  AUD: 'AU',
  BHD: 'BH',
  BRL: 'BR',
  CAD: 'CA',
  CHF: 'CH LI',
  CNY: 'CN',
  CZK: 'CZ',
  DKK: 'DK FO GL',
  EUR: 'AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK',
  GBP: 'GB',
  HKD: 'HK',
  HUF: 'HU',
  IDR: 'ID',
  ILS: 'IL',
  INR: 'IN',
  JPY: 'JP',
  KRW: 'KR',
  MXN: 'MX',
  MYR: 'MY',
  NOK: 'NO',
  NZD: 'NZ',
  PHP: 'PH',
  PLN: 'PL',
  RON: 'RO',
  RUB: 'RU',
  SAR: 'SA',
  SEK: 'SE',
  SGD: 'SG',
  THB: 'TH',
  TRY: 'TR',
  TWD: 'TW',
  VND: 'VN',
  ZAR: 'ZA',
}

export const CURRENCY_OF_REGION: ReadonlyMap<string, string> = new Map(
  Object.entries(REGIONS).flatMap(([currency, regions]) =>
    regions.split(' ').map((region): [string, string] => [region, currency]),
  ),
)

function regionOf(language: string): string | undefined {
  try {
    return new Intl.Locale(language).region
  } catch {
    // A phone can name its language in a form that the browser does not know.
    return undefined
  }
}

/** The currency of the region in the language of the phone, such as `en-SG`. */
export const phoneCurrency = (language = navigator.language): string =>
  CURRENCY_OF_REGION.get(regionOf(language) ?? '') ?? FALLBACK
