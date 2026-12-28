import type { Place } from './place-search'

const countries = new Intl.DisplayNames(['en'], { type: 'region' })

export function countryName(code: string): string {
  try {
    return countries.of(code) ?? code
  } catch {
    // A person can write any text into the field of the country.
    return code
  }
}

/** "Illinois, United States" tells one Springfield from the others. */
export const whereIs = ({ region, country }: Place): string =>
  [region, countryName(country)].filter(Boolean).join(', ')
