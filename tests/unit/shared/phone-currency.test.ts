import { describe, expect, it } from 'vitest'
import { COMMON_CURRENCIES } from '@/lib/trkip-format/constants'
import { CURRENCY_OF_REGION, phoneCurrency } from '@/shared/phone-currency'

describe('The currency of a phone', () => {
  it.each([
    ['en-SG', 'SGD'],
    ['de-DE', 'EUR'],
    ['ja-JP', 'JPY'],
    ['en-US', 'USD'],
    ['zh-Hans-SG', 'SGD'],
    ['pt-br', 'BRL'],
    ['de-DE-u-co-phonebk', 'EUR'],
  ])('follows the region of %s', (language, currency) => {
    expect(phoneCurrency(language)).toBe(currency)
  })

  it.each([
    ['a language without a region', 'en'],
    ['a currency that Tabiki does not know', 'is-IS'],
    ['a large region', 'es-419'],
    ['no language', ''],
    ['an unknown form', 'en_US.UTF-8'],
  ])('is the dollar with %s', (_name, language) => {
    expect(phoneCurrency(language)).toBe('USD')
  })

  it('is always one that Tabiki knows, and each region has one', () => {
    for (const currency of CURRENCY_OF_REGION.values())
      expect(COMMON_CURRENCIES).toContain(currency)
    expect(new Set([...CURRENCY_OF_REGION.values(), 'USD'])).toEqual(
      new Set(COMMON_CURRENCIES),
    )
  })
})
