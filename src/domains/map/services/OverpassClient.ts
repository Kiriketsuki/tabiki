import { browserFetch } from '@/shared/browser-fetch'
import type { PinLocation } from '@/domains/map/models/persisted'

export interface OverpassBbox {
  readonly west: number
  readonly south: number
  readonly east: number
  readonly north: number
}

export interface OverpassSearchParams {
  readonly bbox: readonly [number, number, number, number]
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

const DEFAULT_BASE_URL = 'https://overpass-api.de/api/interpreter'
const DEFAULT_TIMEOUT_MS = 10_000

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

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\"]/g, '\\$&')
}

function buildTextRegex(input: string): string {
  const normalized = normalizeText(input)
  if (!normalized) return ''
  return `.*${escapeRegex(normalized).replace(/\s+/g, '.*')}.*`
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

  lastError: string | null = null

  constructor(options: OverpassClientOptions = {}) {
    this.#baseUrl = options.baseUrl ?? DEFAULT_BASE_URL
    this.#fetchImpl = options.fetchImpl ?? browserFetch
    this.#timeoutMs = Math.max(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, 1000)
  }

  async search(params: OverpassSearchParams): Promise<MapPinCandidate[]> {
    const query = normalizeText(params.query ?? '')
    const categories = parseCategories(params.categories)
    const limit = Math.max(params.limit ?? 50, 1)

    if (!query && categories.length === 0) {
      this.lastError = null
      return []
    }

    const bbox = params.bbox
    const bboxString = bbox.join(',')
    const textRegex = query ? buildTextRegex(query) : ''
    const categorySelectors = buildCategorySelectors(categories)
    const textFields = query
      ? ['name', 'brand', 'operator', 'alt_name']
      : [null]
    const selectorList = categorySelectors.length > 0 ? categorySelectors : ['']
    const elementTypes = ['node', 'way', 'relation']

    const queryBlocks: string[] = []
    for (const selector of selectorList) {
      for (const field of textFields) {
        for (const elementType of elementTypes) {
          const filters: string[] = []
          if (selector) filters.push(selector)
          if (field && textRegex) {
            filters.push(`["${field}"~"${textRegex}",i]`)
          }

          if (filters.length === 0) continue

          queryBlocks.push(`${elementType}${filters.join('')}(${bboxString});`)
        }
      }
    }

    const body = `data=${encodeURIComponent(
      `[out:json][timeout:${Math.ceil(this.#timeoutMs / 1000)}];(${queryBlocks.join(
        '',
      )});out center ${limit};`,
    )}`

    try {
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
        this.lastError = `Overpass query failed (${response.status})`
        return []
      }

      const payload = (await response.json()) as {
        readonly elements?: readonly OverpassElement[]
      }

      const candidates = new Map<string, MapPinCandidate>()
      for (const element of payload.elements ?? []) {
        const coordinates = getCoordinates(element)
        if (!coordinates) continue

        const tags = element.tags ?? {}
        const name =
          normalizeText(tags.name ?? tags.brand ?? tags.operator ?? '') ||
          `${tags.amenity ?? tags.tourism ?? tags.shop ?? 'POI'}`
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
            query && categories.length > 0
              ? 'both'
              : query
                ? 'text'
                : 'category',
        })
      }

      this.lastError = null
      return [...candidates.values()]
    } catch (reason) {
      this.lastError =
        reason instanceof Error ? reason.message : 'Overpass search failed'
      return []
    }
  }
}
