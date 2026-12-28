// @vitest-environment node
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  isNearlyStart,
  readPlaces,
  type PlaceList,
} from '@/domains/trip/places/place-search'
import { whereIs } from '@/domains/trip/places/place-words'

/** The real list, so that a new run of make-places.mjs must know these places too. */
const read = (path: string): string => readFileSync(path, 'utf8')
let list: PlaceList
const first = (text: string) => {
  const [hit] = list.search(text)
  return hit && `${hit.place.name}, ${hit.place.country}`
}

beforeAll(() => {
  list = readPlaces(read('src/domains/trip/places/places.txt'))
})

describe('the goal of a trip', () => {
  it.each([
    ['Kyoto', 'Kyoto, JP'],
    ['kyo', 'Kyoto, JP'],
    ['京都', 'Kyoto, JP'],
    ['箱根', 'Hakone, JP'],
    ['Hallstatt', 'Hallstatt, AT'],
    ['Jiufen', 'Jiufen, TW'],
    ['Chefchaouen', 'Chefchaouen, MA'],
    ['sao paulo', 'São Paulo, BR'],
    ['Zurich', 'Zurich, CH'],
    ['Zürich', 'Zurich, CH'],
    ['Zuerich', 'Zurich, CH'],
    ['kobenhavn', 'Copenhagen, DK'],
    ['Lisboa', 'Lisbon, PT'],
    ['Porto', 'Porto, PT'],
    ['York', 'York, GB'],
    ['new york', 'New York City, US'],
    ['Kansas', 'Kansas, US'],
    ['spring', 'Springfield, US'],
    ['st petersburg', 'Saint Petersburg, RU'],
    ['St. Moritz', 'St. Moritz, CH'],
    ['japanese', 'Japanese Alps, JP'],
    ['เชียงใหม่', 'Chiang Mai, TH'],
    ['Yosemite', 'Yosemite National Park, US'],
  ])('finds "%s"', (text, place) => {
    expect(first(text)).toBe(place)
  })

  it('forgives one wrong letter in a longer name', () => {
    expect(first('Marakech')).toBe('Marrakech, MA')
    expect(first('Dubrovnk')).toBe('Dubrovnik, HR')
    expect(first('Barcelonna')).toBe('Barcelona, ES')
  })

  it('names the state when a country has the name more than once', () => {
    const regions = list.search('Springfield').map(({ place }) => place.region)
    expect(new Set(regions).size).toBe(regions.length)
    expect(regions).toContain('Illinois')
  })

  it('names no country for a place in several countries', () => {
    for (const text of ['Alps', 'Jerusalem', 'Mount Everest', 'Crimea']) {
      const [{ place }] = list.search(text)
      expect(place.country, place.name).toBe('')
      expect(whereIs(place)).toBe('')
    }
  })

  it('finds nothing for one letter and for nonsense', () => {
    expect(list.search('k')).toEqual([])
    expect(list.search('  ')).toEqual([])
    expect(list.search('qqqqqqqq')).toEqual([])
  })

  it.each(['de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'ja', 'zh', 'ko', 'ru'])(
    'has names in "%s" that fit the list',
    (language) => {
      const [version, ...names] = read(`public/places/${language}.txt`).split(
        '\n',
      )
      expect(version).toBe(list.version)
      expect(names).toHaveLength(list.places.length)
    },
  )

  it('finds a place in the language of the person', () => {
    const german = readPlaces(read('src/domains/trip/places/places.txt'))
    expect(german.search('Lissabon')).toEqual([])
    german.addNames(read('public/places/de.txt').split('\n').slice(1))
    const [hit] = german.search('Lissabon')
    expect(hit).toMatchObject({ alias: 'Lissabon', isExact: true })
    expect(hit.place.name).toBe('Lisbon')
  })
})

describe('one wrong letter', () => {
  it.each([
    ['barcelona', 'barcelonna', true],
    ['dubrovnik', 'dubrovnk', true],
    ['marrakech', 'marrakesh', true],
    ['kyoto', 'tokyo', false],
  ])('%s and %s', (name, text, isNear) => {
    expect(isNearlyStart(name, text)).toBe(isNear)
  })
})
