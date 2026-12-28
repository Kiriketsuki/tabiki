import { browserFetch } from '@/shared/browser-fetch'
import type { PinLocation } from '@/domains/map/models/persisted'

/** Four names, because four bare numbers went to the server in a wrong order. */
export interface OverpassBbox {
  readonly west: number
  readonly south: number
  readonly east: number
  readonly north: number
}

export interface OverpassSearchParams {
  readonly bbox: OverpassBbox
  readonly query?: string | null
  readonly categories?: readonly string[] | string | null
  readonly limit?: number
}

export interface MapPinCandidate {
  readonly id: string
  readonly location: PinLocation
  readonly category: string | null
  readonly categories: readonly string[]
  readonly tags: Readonly<Record<string, string>>
  readonly source: 'osm'
  readonly matched_by: 'text' | 'category' | 'both'
}

export interface OverpassClientOptions {
  readonly baseUrl?: string
  readonly fetchImpl?: typeof fetch
  readonly timeoutMs?: number
}

interface OverpassElement {
  readonly type?: string
  readonly id?: number
  readonly lat?: number
  readonly lon?: number
  readonly center?: {
    readonly lat?: number
    readonly lon?: number
  }
  readonly tags?: Record<string, string>
}

/** The terms ask for an address that a new build can change. */
const DEFAULT_BASE_URL =
  import.meta.env.VITE_PLACE_SERVER || 'https://overpass-api.de/api/interpreter'
const DEFAULT_TIMEOUT_MS = 10_000
/** In Tokyo, most places have their Latin name only in "name:en". */
const TEXT_FIELDS = ['name', 'name:en', 'brand', 'operator', 'alt_name']

const CATEGORY_SELECTORS: Record<string, readonly string[]> = {
  food: [
    '["amenity"~"restaurant|cafe|bar|fast_food|food_court|biergarten",i]',
    '["shop"~"bakery|deli|ice_cream",i]',
  ],
  drink: ['["amenity"~"bar|pub|cafe|biergarten",i]'],
  sightseeing: [
    '["tourism"~"attraction|museum|gallery|viewpoint|zoo|theme_park",i]',
    '["historic"~".+",i]',
  ],
  culture: [
    '["tourism"~"museum|gallery|artwork|attraction",i]',
    '["amenity"="theatre"]',
  ],
  nature: [
    '["leisure"~"park|garden|nature_reserve|playground",i]',
    '["natural"~".+",i]',
  ],
  shopping: ['["shop"~".+",i]'],
  stay: ['["tourism"~"hotel|hostel|guest_house|apartment|motel",i]'],
  transport: [
    '["public_transport"~".+",i]',
    '["railway"~".+",i]',
    '["amenity"~"bus_station|ferry_terminal",i]',
  ],
  nightlife: ['["amenity"~"bar|pub|nightclub",i]'],
}

function normalizeText(input: string): string {
  return input.trim().replace(/\s+/g, ' ')
}

/** Text between quotes in the language of the place server. */
function quote(text: string): string {
  return `"${text.replace(/[\\"]/g, '\\$&')}"`
}

const APOSTROPHES = "'’‘´`"
/** A person types "cafe" and means "Café", also on a phone in another language. */
const LETTERS_WITH_ACCENTS: Readonly<Record<string, string>> = {
  a: 'áàâãäåāă',
  c: 'çćč',
  e: 'éèêëēęě',
  i: 'íìîïīı',
  n: 'ñńň',
  o: 'óòôõöøōő',
  s: 'śšşș',
  u: 'úùûüūůű',
  y: 'ýÿ',
  z: 'źžż',
}

const anyOf = (letters: string): string => `(${[...letters].join('|')})`

function letterPattern(letter: string): string {
  if (APOSTROPHES.includes(letter)) return anyOf(APOSTROPHES)
  const plain = letter.normalize('NFD')[0].toLowerCase()
  const accents = LETTERS_WITH_ACCENTS[plain]
  if (accents) return anyOf(plain + accents)
  return letter.replace(/[.*+?^${}()|[\]\\]/, '\\$&')
}

function buildTextRegex(input: string): string {
  return input
    .normalize('NFC')
    .split(' ')
    .map((word) => [...word].map(letterPattern).join(''))
    .join('.*')
}

/** A map that a person moved around the world can show a longitude over 180. */
function wrapLongitude(degrees: number): number {
  if (Math.abs(degrees) <= 180) return degrees
  return ((((degrees + 180) % 360) + 360) % 360) - 180
}

/** The place server reads the sides in the order south, west, north, east. */
function areaSetting({ south, west, north, east }: OverpassBbox): string {
  const wholeWorld = east - west >= 360
  return `[bbox:${[
    south,
    wholeWorld ? -180 : wrapLongitude(west),
    north,
    wholeWorld ? 180 : wrapLongitude(east),
  ].join(',')}]`
}

const OTHER_SCRIPT = /(?!\p{Script=Latin})\p{L}/u

/** For example "Ueno (上野)", so a person can read a sign and the list. */
function placeName(tags: Record<string, string>): string {
  const name = normalizeText(tags.name ?? tags.brand ?? tags.operator ?? '')
  const english = normalizeText(tags['name:en'] ?? '')
  return english && english !== name && OTHER_SCRIPT.test(name)
    ? `${english} (${name})`
    : name
}

function parseCategories(
  categories: readonly string[] | string | null | undefined,
): string[] {
  if (categories == null) return []
  const raw = Array.isArray(categories) ? categories : [categories]
  return raw
    .map((entry) => normalizeText(entry).toLowerCase())
    .filter((entry) => entry.length > 0)
}

function buildCategorySelectors(categories: readonly string[]): string[] {
  const selectors: string[] = []
  for (const category of categories) {
    const predefined = CATEGORY_SELECTORS[category]
    if (predefined) {
      selectors.push(...predefined)
      continue
    }
    continue
  }
  return [...new Set(selectors)]
}

function buildAddress(tags: Record<string, string>): string | undefined {
  const lines = [
    [tags['addr:housenumber'], tags['addr:street']]
      .filter((part): part is string => Boolean(part))
      .join(' '),
    tags['addr:suburb'],
    tags['addr:city'],
    tags['addr:postcode'],
    tags['addr:country'],
  ].filter(
    (line): line is string =>
      typeof line === 'string' && line.trim().length > 0,
  )

  if (lines.length === 0) return undefined
  return lines.join(', ')
}

function collectCategories(tags: Record<string, string>): string[] {
  const values = [
    tags['amenity'],
    tags['tourism'],
    tags['leisure'],
    tags['shop'],
    tags['historic'],
    tags['craft'],
    tags['office'],
    tags['railway'],
    tags['public_transport'],
    tags['natural'],
  ].filter((value): value is string => Boolean(value))

  return [...new Set(values)]
}

function getCoordinates(element: OverpassElement): {
  readonly lat: number
  readonly lng: number
} | null {
  if (
    typeof element.lat === 'number' &&
    Number.isFinite(element.lat) &&
    typeof element.lon === 'number' &&
    Number.isFinite(element.lon)
  ) {
    return { lat: element.lat, lng: element.lon }
  }

  if (
    typeof element.center?.lat === 'number' &&
    Number.isFinite(element.center.lat) &&
    typeof element.center?.lon === 'number' &&
    Number.isFinite(element.center.lon)
  ) {
    return { lat: element.center.lat, lng: element.center.lon }
  }

  return null
}

function buildElementId(element: OverpassElement): string {
  const type = element.type ?? 'element'
  const id = element.id ?? 0
  return `osm:${type}/${id}`
}

function createTimeoutSignal(timeoutMs: number): AbortSignal | undefined {
  if (typeof AbortSignal === 'undefined') return undefined
  if (typeof AbortSignal.timeout !== 'function') return undefined
  return AbortSignal.timeout(timeoutMs)
}

export class OverpassClient {
  readonly #baseUrl: string
  readonly #fetchImpl: typeof fetch
  readonly #timeoutMs: number

  constructor(options: OverpassClientOptions = {}) {
    this.#baseUrl = options.baseUrl ?? DEFAULT_BASE_URL
    this.#fetchImpl = options.fetchImpl ?? browserFetch
    this.#timeoutMs = Math.max(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, 1000)
  }

  /** Throws when the server gives no answer, so nobody reads "No places found". */
  async search(params: OverpassSearchParams): Promise<MapPinCandidate[]> {
    const query = normalizeText(params.query ?? '')
    const categories = parseCategories(params.categories)
    const limit = Math.max(params.limit ?? 50, 1)

    if (!query && categories.length === 0) return []

    const textFilter = query ? `~${quote(buildTextRegex(query))},i]` : ''
    const textFields = query ? TEXT_FIELDS : [null]
    const categorySelectors = buildCategorySelectors(categories)
    const selectorList = categorySelectors.length > 0 ? categorySelectors : ['']

    const filters = selectorList.flatMap((selector) =>
      textFields.map((field) =>
        field ? `${selector}[${quote(field)}${textFilter}` : selector,
      ),
    )
    const blocks = filters.filter(Boolean).map((filter) => `nwr${filter};`)
    if (blocks.length === 0) return []

    const seconds = Math.ceil(this.#timeoutMs / 1000)
    const body = `data=${encodeURIComponent(
      `[out:json][timeout:${seconds}]${areaSetting(params.bbox)};(${blocks.join('')});out center ${limit};`,
    )}`

    const response = await this.#fetchImpl(this.#baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Accept: 'application/json',
      },
      body,
      signal: createTimeoutSignal(this.#timeoutMs),
    })

    if (!response.ok) {
      throw new Error(`The place server answered ${response.status}.`)
    }

    const payload = (await response.json()) as {
      readonly elements?: readonly OverpassElement[]
      readonly remark?: string
    }
    // The server also answers 200 when its own time is over.
    if (payload.remark?.includes('error')) throw new Error(payload.remark)

    const candidates = new Map<string, MapPinCandidate>()
    for (const element of payload.elements ?? []) {
      const coordinates = getCoordinates(element)
      if (!coordinates) continue

      const tags = element.tags ?? {}
      const name =
        placeName(tags) ||
        `${tags.amenity ?? tags.tourism ?? tags.shop ?? 'Place'}`
      const categoriesForPin = collectCategories(tags)
      const address = buildAddress(tags)
      const id = buildElementId(element)

      candidates.set(id, {
        id,
        location: {
          lat: coordinates.lat,
          lng: coordinates.lng,
          name,
          ...(address ? { address } : {}),
          place_id: tags.wikidata ?? id,
        },
        category: categoriesForPin[0] ?? null,
        categories: categoriesForPin,
        tags,
        source: 'osm',
        matched_by:
          query && categories.length > 0 ? 'both' : query ? 'text' : 'category',
      })
    }

    return [...candidates.values()]
  }
}
