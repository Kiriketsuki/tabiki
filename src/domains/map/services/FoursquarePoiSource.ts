import { browserFetch } from '@/shared/browser-fetch'
import type {
  PinLocation,
  PersistedPin,
  PoiCategory,
  PoiEnrichment,
  PoiHours,
  PoiTip,
} from '@/domains/map/models/persisted'

export interface PoiDataSource {
  readonly priority: number
  readonly name: string
  canEnrich(pin: PersistedPin): boolean
  fetchEnrichment(
    pin: PersistedPin,
    queryName?: string | null,
  ): Promise<PoiEnrichment | null>
}

export interface FoursquarePoiSourceOptions {
  readonly apiKey?: string | null
  readonly baseUrl?: string
  readonly fetchImpl?: typeof fetch
  readonly tipsLimit?: number
  readonly timeoutMs?: number
}

interface FoursquareCategory {
  readonly id?: number | string
  readonly name?: string
  readonly icon?: {
    readonly prefix?: string
    readonly suffix?: string
  }
}

interface FoursquarePhoto {
  readonly prefix?: string
  readonly suffix?: string
  readonly width?: number
  readonly height?: number
}

interface FoursquareHours {
  readonly open_now?: boolean
  readonly display?: readonly string[] | string
}

interface FoursquareSearchResult {
  readonly fsq_id?: string
  readonly name?: string
  readonly categories?: readonly FoursquareCategory[]
  readonly rating?: number
  readonly price?: number
  readonly hours?: FoursquareHours
  readonly photos?: readonly FoursquarePhoto[]
  readonly geocodes?: {
    readonly main?: {
      readonly latitude?: number
      readonly longitude?: number
    }
  }
}

interface FoursquareTipResult {
  readonly id?: string
  readonly text?: string
  readonly created_at?: string
}

const DEFAULT_BASE_URL = 'https://api.foursquare.com/v3'
const DEFAULT_TIMEOUT_MS = 15_000
const DEFAULT_TIPS_LIMIT = 3

function normalizeText(input: string): string {
  return input.trim().replace(/\s+/g, ' ').toLowerCase()
}

function isFiniteCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function getTimeoutSignal(timeoutMs: number): AbortSignal | undefined {
  if (typeof AbortSignal === 'undefined') return undefined
  if (typeof AbortSignal.timeout !== 'function') return undefined
  return AbortSignal.timeout(timeoutMs)
}

function buildCategoryIcon(category: FoursquareCategory): string {
  const prefix = category.icon?.prefix
  const suffix = category.icon?.suffix
  if (!prefix || !suffix) return ''
  return `${prefix}64${suffix}`
}

function buildPhotoUrl(photo: FoursquarePhoto | undefined): string | undefined {
  if (!photo?.prefix || !photo.suffix) return undefined
  const width = photo.width ?? 800
  const height = photo.height ?? 600
  return `${photo.prefix}${width}x${height}${photo.suffix}`
}

function buildHoursDisplay(
  hours: FoursquareHours | undefined,
): PoiHours | undefined {
  if (!hours) return undefined
  const display = Array.isArray(hours.display)
    ? hours.display.filter((line) => line.trim().length > 0).join(' · ')
    : typeof hours.display === 'string'
      ? hours.display.trim()
      : ''

  return {
    open_now: Boolean(hours.open_now),
    display:
      display.length > 0 ? display : hours.open_now ? 'Open now' : 'Closed now',
  }
}

function buildCategories(
  categories: readonly FoursquareCategory[] | undefined,
): PoiCategory[] {
  return (categories ?? [])
    .map<PoiCategory | null>((category, index) => {
      const name = category.name?.trim()
      if (!name) return null
      return {
        id:
          typeof category.id === 'number'
            ? category.id
            : Number.parseInt(String(category.id ?? index), 10) || index,
        name,
        icon_url: buildCategoryIcon(category),
      }
    })
    .filter((category): category is PoiCategory => category !== null)
}

function buildTips(
  tips: readonly FoursquareTipResult[] | undefined,
  fsqId: string,
): PoiTip[] {
  return (tips ?? [])
    .map<PoiTip | null>((tip, index) => {
      const text = tip.text?.trim()
      if (!text) return null
      return {
        id: tip.id ?? `tip-${fsqId}-${index}`,
        text,
        created_at: tip.created_at ?? new Date().toISOString(),
      }
    })
    .filter((tip): tip is PoiTip => tip !== null)
}

function isMatchByName(
  result: FoursquareSearchResult,
  queryName: string,
): boolean {
  const normalizedResult = normalizeText(result.name ?? '')
  const normalizedQuery = normalizeText(queryName)
  if (!normalizedResult || !normalizedQuery) return false
  return (
    normalizedResult === normalizedQuery ||
    normalizedResult.includes(normalizedQuery) ||
    normalizedQuery.includes(normalizedResult)
  )
}

function getCandidateCoordinates(pin: PersistedPin): PinLocation | null {
  const { lat, lng } = pin.location
  if (!isFiniteCoordinate(lat) || !isFiniteCoordinate(lng)) return null
  return pin.location
}

function distanceScore(
  pin: PersistedPin,
  result: FoursquareSearchResult,
): number {
  const coordinates = result.geocodes?.main
  if (
    !coordinates ||
    !isFiniteCoordinate(coordinates.latitude) ||
    !isFiniteCoordinate(coordinates.longitude)
  ) {
    return Number.POSITIVE_INFINITY
  }

  const pinCoordinates = getCandidateCoordinates(pin)
  if (!pinCoordinates) return Number.POSITIVE_INFINITY

  const latDelta = pinCoordinates.lat - coordinates.latitude
  const lngDelta = pinCoordinates.lng - coordinates.longitude
  return Math.hypot(latDelta, lngDelta)
}

function chooseBestResult(
  results: readonly FoursquareSearchResult[],
  pin: PersistedPin,
  queryName: string,
): FoursquareSearchResult | null {
  if (results.length === 0) return null

  const scored = [...results].sort((left, right) => {
    const leftExact = isMatchByName(left, queryName)
    const rightExact = isMatchByName(right, queryName)
    if (leftExact !== rightExact) {
      return leftExact ? -1 : 1
    }

    const leftDistance = distanceScore(pin, left)
    const rightDistance = distanceScore(pin, right)
    if (leftDistance !== rightDistance) {
      return leftDistance - rightDistance
    }

    return (right.rating ?? 0) - (left.rating ?? 0)
  })

  return scored[0] ?? null
}

function buildQueryName(pin: PersistedPin, queryName?: string | null): string {
  return (
    queryName?.trim() || pin.location.name?.trim() || pin.poi_data?.name || ''
  )
}

function buildPhotoUrlFromResult(
  result: FoursquareSearchResult,
): string | undefined {
  return buildPhotoUrl(result.photos?.[0])
}

function createTipUrl(baseUrl: string, fsqId: string, limit: number): string {
  const url = new URL(`/places/${fsqId}/tips`, baseUrl)
  url.searchParams.set('limit', String(limit))
  return url.toString()
}

function createSearchUrl(
  baseUrl: string,
  pin: PersistedPin,
  queryName: string,
  limit: number,
): URL {
  const url = new URL('/places/search', baseUrl)
  url.searchParams.set('ll', `${pin.location.lat},${pin.location.lng}`)
  url.searchParams.set('query', queryName)
  url.searchParams.set('limit', String(limit))
  return url
}

function shouldReuseCachedEnrichment(
  pin: PersistedPin,
  queryName: string,
): boolean {
  if (!pin.poi_data) return false
  if (!queryName) return true
  return normalizeText(pin.poi_data.name) === normalizeText(queryName)
}

function enrichFromResult(
  pin: PersistedPin,
  result: FoursquareSearchResult,
  tips: readonly PoiTip[],
): PoiEnrichment {
  const fsqId = result.fsq_id ?? pin.location.place_id ?? pin.id
  const name =
    result.name?.trim() || pin.location.name || pin.poi_data?.name || fsqId

  return {
    fsq_id: fsqId,
    name,
    categories: buildCategories(result.categories),
    ...(typeof result.rating === 'number' ? { rating: result.rating } : {}),
    ...(typeof result.price === 'number' &&
    result.price >= 1 &&
    result.price <= 4
      ? { price: result.price as 1 | 2 | 3 | 4 }
      : {}),
    ...(buildHoursDisplay(result.hours)
      ? { hours: buildHoursDisplay(result.hours) }
      : {}),
    ...(buildPhotoUrlFromResult(result)
      ? { photo_url: buildPhotoUrlFromResult(result) }
      : {}),
    ...(tips.length > 0 ? { tips, tips_count: tips.length } : {}),
    fetched_at: new Date().toISOString(),
  }
}

export class FoursquarePoiSource implements PoiDataSource {
  readonly priority = 20
  readonly name = 'foursquare'

  readonly #apiKey: string | null
  readonly #baseUrl: string
  readonly #fetchImpl: typeof fetch
  readonly #tipsLimit: number
  readonly #timeoutMs: number

  constructor(options: FoursquarePoiSourceOptions = {}) {
    this.#apiKey = options.apiKey ?? import.meta.env.VITE_FSQ_API_KEY ?? null
    this.#baseUrl = options.baseUrl ?? DEFAULT_BASE_URL
    this.#fetchImpl = options.fetchImpl ?? browserFetch
    this.#tipsLimit = Math.max(options.tipsLimit ?? DEFAULT_TIPS_LIMIT, 0)
    this.#timeoutMs = Math.max(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, 1000)
  }

  get hasApiKey(): boolean {
    return Boolean(this.#apiKey)
  }

  canEnrich(pin: PersistedPin): boolean {
    return (
      isFiniteCoordinate(pin.location.lat) &&
      isFiniteCoordinate(pin.location.lng) &&
      (Boolean(pin.location.name?.trim()) || Boolean(pin.poi_data?.name))
    )
  }

  async fetchEnrichment(
    pin: PersistedPin,
    queryName?: string | null,
  ): Promise<PoiEnrichment | null> {
    if (!this.hasApiKey) {
      return pin.poi_data ?? null
    }

    const query = buildQueryName(pin, queryName)
    if (!query) {
      return pin.poi_data ?? null
    }

    if (shouldReuseCachedEnrichment(pin, queryName?.trim() ?? '')) {
      return pin.poi_data
    }

    const searchUrl = createSearchUrl(
      this.#baseUrl,
      pin,
      query,
      Math.max(20, this.#tipsLimit),
    )

    try {
      const searchResponse = await this.#fetchImpl(searchUrl, {
        method: 'GET',
        headers: {
          Authorization: this.#apiKey as string,
          Accept: 'application/json',
        },
        signal: getTimeoutSignal(this.#timeoutMs),
      })

      if (!searchResponse.ok) {
        return pin.poi_data ?? null
      }

      const searchPayload = (await searchResponse.json()) as {
        readonly results?: readonly FoursquareSearchResult[]
      }

      const bestResult = chooseBestResult(
        searchPayload.results ?? [],
        pin,
        query,
      )
      if (!bestResult?.fsq_id) {
        return pin.poi_data ?? null
      }

      const tips = await this.#fetchTips(bestResult.fsq_id)
      return enrichFromResult(pin, bestResult, tips)
    } catch {
      return pin.poi_data ?? null
    }
  }

  async #fetchTips(fsqId: string): Promise<readonly PoiTip[]> {
    if (!this.hasApiKey || this.#tipsLimit === 0) return []

    try {
      const response = await this.#fetchImpl(
        createTipUrl(this.#baseUrl, fsqId, this.#tipsLimit),
        {
          method: 'GET',
          headers: {
            Authorization: this.#apiKey as string,
            Accept: 'application/json',
          },
          signal: getTimeoutSignal(this.#timeoutMs),
        },
      )

      if (!response.ok) {
        return []
      }

      const payload = (await response.json()) as {
        readonly results?: readonly FoursquareTipResult[]
      }
      return buildTips((payload.results ?? []).slice(0, this.#tipsLimit), fsqId)
    } catch {
      return []
    }
  }
}
