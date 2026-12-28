/** Finds the goal of a trip in the list of places. The list comes from make-places.mjs. */

export interface Place {
  readonly name: string
  /** The name on the signs there, when it is another one. */
  readonly local?: string
  /** Only for a name that exists more than once in its country. */
  readonly region?: string
  /** The two letters of ISO 3166. Empty for a place in several countries. */
  readonly country: string
  readonly lat: number
  readonly lng: number
  /** More for a place that more people know. */
  readonly fame: number
}

export interface PlaceHit {
  readonly place: Place
  /** The name in the language of the person, when that one matched. */
  readonly alias?: string
  readonly isExact: boolean
}

export interface PlaceList {
  readonly version: string
  readonly places: readonly Place[]
  search(text: string, limit?: number): readonly PlaceHit[]
  /** Adds the names in the language of the person. The order is the one of the list. */
  addNames(names: readonly string[]): void
}

/** Letters that Unicode does not take apart. */
const LETTERS: Readonly<Record<string, string>> = {
  ß: 'ss',
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  æ: 'ae',
  œ: 'oe',
  ı: 'i',
  ə: 'e',
}

/** "São Paulo" and "sao paulo" give the same text. */
export function foldName(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ßøłđðþæœıə]/g, (letter) => LETTERS[letter])
    .normalize('NFKD')
    .replace(/[\p{M}'’ʻ.]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^st /, 'saint ')
}

/** A person can write "Zuerich" for "Zürich". */
const withoutSpelledDots = (text: string): string =>
  text.replace(/([aou])e/g, '$1')

/** Thai, Chinese and other names have no space in front of their main word. */
const hasNoSpaces = (text: string): boolean =>
  /[^\p{Script=Latin}\d ]/u.test(text)

const EXACT = 3
const START = 2
const INSIDE = 1

function scoreOf(name: string, text: string, isInside: boolean): number {
  if (!name) return 0
  if (name === text) return EXACT
  if (name.startsWith(text)) return START
  return name.includes(isInside ? text : ` ${text}`) ? INSIDE : 0
}

/** True when one letter is wrong, missing or too much. The name can go on. */
export function isNearlyStart(name: string, text: string): boolean {
  let at = 0
  while (at < text.length && name[at] === text[at]) at += 1
  if (at === text.length) return true
  return (
    name.startsWith(text.slice(at + 1), at + 1) ||
    name.startsWith(text.slice(at + 1), at) ||
    name.startsWith(text.slice(at), at + 1)
  )
}

/**
 * A person who writes "New York" means the city, not the state. "Spring" does not mean the
 * small Spring City.
 */
const KNOWN_CITY = 4
const HITS = 5
/** A shorter text has too many names that are one letter away. */
const LETTERS_FOR_A_GUESS = 5
/** An exact name counts more than a more famous place that only starts like it. */
const BONUS = [0, 0, 3, 20]

const lines = (text = ''): string[] => text.split('\n')
const numbers = (text = ''): number[] =>
  text.split(' ').map((value) => Number(value) / 100)

/** make-places.mjs writes this in place of a country. */
const SEVERAL = 'ZZ'

export function readPlaces(file: string): PlaceList {
  const [version, countries, names, locals, regions, fame, lats, lngs] =
    file.split('\f')
  const country = countries
    .split(' ')
    .flatMap((part) =>
      Array<string>(Number(part.slice(2))).fill(
        part.startsWith(SEVERAL) ? '' : part.slice(0, 2),
      ),
    )
  const local = lines(locals)
  const region = lines(regions)
  const lat = numbers(lats)
  const lng = numbers(lngs)
  const places = lines(names).map(
    (name, index): Place => ({
      name,
      ...(local[index] && { local: local[index] }),
      ...(region[index] && { region: region[index] }),
      country: country[index],
      lat: lat[index],
      lng: lng[index],
      fame: parseInt(fame[index], 36),
    }),
  )

  const keys = places.map((place) => foldName(place.name))
  const localKeys = places.map((place) => foldName(place.local ?? ''))
  let aliases: readonly string[] = []
  let aliasKeys: readonly string[] = []

  /** Reads each place once and keeps the best ones. */
  function rank(
    limit: number,
    score: (index: number) => { value: number; alias?: string },
  ): PlaceHit[] {
    const hits = places.flatMap((place, index) => {
      const { value, alias } = score(index)
      return value
        ? [
            {
              place,
              alias,
              isExact: value === EXACT,
              weight: BONUS[value] + place.fame,
            },
          ]
        : []
    })
    return hits
      .sort((a, b) => b.weight - a.weight)
      .slice(0, limit)
      .map(({ place, alias, isExact }) => ({ place, alias, isExact }))
  }

  function find(text: string, limit: number): PlaceHit[] {
    const isInside = hasNoSpaces(text)
    return rank(limit, (index) => {
      const isKnownCity =
        places[index].fame >= KNOWN_CITY && keys[index] === `${text} city`
      const own = Math.max(
        isKnownCity ? EXACT : 0,
        scoreOf(keys[index], text, isInside),
        scoreOf(localKeys[index], text, isInside),
      )
      const other = scoreOf(aliasKeys[index] ?? '', text, isInside)
      return other > own
        ? { value: other, alias: aliases[index] }
        : { value: own }
    })
  }

  return {
    version,
    places,
    addNames(names) {
      aliases = names
      aliasKeys = names.map(foldName)
    },
    search(input, limit = HITS) {
      const text = foldName(input)
      if (text.length < (hasNoSpaces(text) ? 1 : 2)) return []
      const hits = find(text, limit)
      if (hits.length > 0) return hits
      const other = withoutSpelledDots(text)
      const spelled = other === text ? [] : find(other, limit)
      if (spelled.length > 0 || text.length < LETTERS_FOR_A_GUESS)
        return spelled
      return rank(limit, (index) => ({
        value: [keys[index], localKeys[index]].some(
          (name) => name && isNearlyStart(name, text),
        )
          ? INSIDE
          : 0,
      }))
    },
  }
}
