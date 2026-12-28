import { requestLimit, type RequestLimit } from '@/shared/request-limit'
import { logger } from '@/shared/logger'
import { saveError } from '@/shared/db/storage-full'
import { computed, hasInjectionContext, inject, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { defineStore } from 'pinia'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import { generateItemId } from '@/lib/trkip-format/ids/generate-id'
import type {
  PersistedPin,
  PoiEnrichment,
  PoiTip,
} from '@/domains/map/models/persisted'
import { PinRepository } from '@/domains/map/repositories/PinRepository'
import {
  FoursquarePoiSource,
  type PoiDataSource,
} from '@/domains/map/services/FoursquarePoiSource'
import {
  OverpassClient,
  type MapPinCandidate,
  type OverpassSearchParams,
} from '@/domains/map/services/OverpassClient'

export interface PinStoreSearchParams extends Omit<
  OverpassSearchParams,
  'limit'
> {
  readonly tripId: string
  readonly limit?: number
}

export interface PinView {
  readonly pin: PersistedPin
  readonly enrichment: PoiEnrichment | null
  readonly tips: readonly PoiTip[]
  readonly cached: boolean
}

export interface PromotePoiParams {
  readonly tripId?: string | null
  readonly dayId: string
  readonly pin: PersistedPin
  readonly sortOrder?: number
}

export interface PromotePoiResult {
  readonly pin: PersistedPin
  readonly item: PersistedItem
}

export interface PinStoreApi {
  readonly activeTripId: Ref<string | null>
  readonly persistedPins: Ref<readonly PersistedPin[]>
  readonly poiPins: Ref<readonly PersistedPin[]>
  readonly allPins: ComputedRef<readonly PersistedPin[]>
  readonly loading: Ref<boolean>
  readonly searching: Ref<boolean>
  readonly promoting: Ref<boolean>
  readonly error: Ref<string | null>
  readonly offlineFallbackUsed: Ref<boolean>
  readonly hasSearched: Ref<boolean>
  readonly lastSearchState: Ref<SearchState>
  loadPins(tripId: string): Promise<readonly PersistedPin[]>
  searchPois(params: PinStoreSearchParams): Promise<readonly PersistedPin[]>
  getPin(pinId: string): PersistedPin | null
  getPinView(pinId: string): PinView | null
  promotePoiToItinerary(params: PromotePoiParams): Promise<PromotePoiResult>
  forgetTrip(tripId: string): void
  clearPoiSearch(): void
  reportSearchError(message: string): void
}

export interface PinStoreDependencies {
  readonly db?: ISqliteAdapter | null
  readonly pinRepository?: {
    findByTripId(tripId: string): Promise<readonly PersistedPin[]>
    addToDay(pin: PersistedPin, item: PersistedItem): Promise<PersistedPin>
  }
  readonly itemRepository?: {
    findByDayId(dayId: string): Promise<readonly PersistedItem[]>
  }
  readonly overpassClient?: OverpassClient
  readonly poiSource?: PoiDataSource
  readonly isOnline?: () => boolean
  readonly now?: () => Date
  readonly searchLimit?: RequestLimit
}

/** The terms of the place server allow an app 10 requests in a minute. */
const SEARCHES_PER_MINUTE = 10

export type SearchState =
  | 'idle'
  | 'loading'
  | 'results'
  | 'empty'
  | 'offline'
  | 'limited'
  | 'error'

const DEFAULT_CATEGORY = 'activity'

function normalizeText(input: string): string {
  return input.trim().replace(/\s+/g, ' ')
}

function nowIso(now: () => Date): string {
  return now().toISOString()
}

function buildPoiCacheKey(pin: PersistedPin): string {
  return pin.poi_data?.fsq_id ?? pin.location.place_id ?? pin.id
}

function buildSearchKey(params: PinStoreSearchParams): string {
  return JSON.stringify({
    tripId: params.tripId,
    bbox: params.bbox,
    query: normalizeText(params.query ?? ''),
    categories: Array.isArray(params.categories)
      ? [...params.categories].map((entry) => normalizeText(entry))
      : params.categories,
    limit: params.limit ?? 50,
  })
}

function clonePin(pin: PersistedPin): PersistedPin {
  return {
    ...pin,
    location: {
      ...pin.location,
    },
    poi_data: pin.poi_data
      ? {
          ...pin.poi_data,
          categories: [...pin.poi_data.categories],
          ...(pin.poi_data.tips ? { tips: [...pin.poi_data.tips] } : {}),
        }
      : null,
  }
}

function candidateToPin(
  candidate: MapPinCandidate,
  tripId: string,
  now: () => Date,
): PersistedPin {
  const stamp = nowIso(now)
  return {
    id: `poi:${tripId}:${candidate.id}`,
    trip_id: tripId,
    source: 'poi',
    day_id: null,
    sort_order: null,
    location: {
      lat: candidate.location.lat,
      lng: candidate.location.lng,
      name: candidate.location.name,
      ...(candidate.location.address
        ? { address: candidate.location.address }
        : {}),
      ...(candidate.location.place_id
        ? { place_id: candidate.location.place_id }
        : {}),
    },
    poi_data: null,
    created_at: stamp,
    updated_at: stamp,
  }
}

function mergePinLists(
  persistedPins: readonly PersistedPin[],
  poiPins: readonly PersistedPin[],
): PersistedPin[] {
  const merged = new Map<string, PersistedPin>()
  for (const pin of persistedPins) {
    merged.set(pin.id, clonePin(pin))
  }
  for (const pin of poiPins) {
    merged.set(pin.id, clonePin(pin))
  }
  return [...merged.values()]
}

function isOnlineDefault(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine
}

function chooseLabel(pin: PersistedPin): string {
  return (
    pin.poi_data?.name?.trim() ||
    pin.location.name?.trim() ||
    pin.location.address?.trim() ||
    'Place'
  )
}

function chooseLocationName(pin: PersistedPin): string {
  return pin.location.name?.trim() || pin.poi_data?.name || 'Place'
}

export function createPinStore(deps: PinStoreDependencies = {}): PinStoreApi {
  const injectedDb =
    deps.db ?? (hasInjectionContext() ? inject(DB_KEY, null) : null)

  const persistedPins = ref<readonly PersistedPin[]>([])
  const poiPins = ref<readonly PersistedPin[]>([])
  const activeTripId = ref<string | null>(null)
  const loading = ref(false)
  const searching = ref(false)
  const promoting = ref(false)
  const error = ref<string | null>(null)
  const offlineFallbackUsed = ref(false)
  const hasSearched = ref(false)
  const lastSearchState = ref<SearchState>('idle')

  const enrichmentCache = new Map<string, PoiEnrichment>()
  const tipsCache = new Map<string, readonly PoiTip[]>()
  const searchCache = new Map<string, readonly PersistedPin[]>()
  const searchLimit =
    deps.searchLimit ?? requestLimit(SEARCHES_PER_MINUTE, 60_000)
  let searchId = 0
  let pinsLoadedForTrip: string | null = null

  function resolvePinRepository(): NonNullable<
    PinStoreDependencies['pinRepository']
  > {
    if (deps.pinRepository) return deps.pinRepository
    if (!injectedDb) {
      throw new Error('Database not available')
    }
    return new PinRepository(injectedDb)
  }

  function resolveItemRepository(): NonNullable<
    PinStoreDependencies['itemRepository']
  > {
    if (deps.itemRepository) return deps.itemRepository
    if (!injectedDb) {
      throw new Error('Database not available')
    }
    return new ItemRepository(injectedDb)
  }

  function resolveOverpassClient(): OverpassClient {
    return deps.overpassClient ?? new OverpassClient()
  }

  function resolvePoiSource(): PoiDataSource {
    return deps.poiSource ?? new FoursquarePoiSource()
  }

  function isOnline(): boolean {
    if (deps.isOnline) return deps.isOnline()
    return isOnlineDefault()
  }

  function now(): Date {
    return deps.now?.() ?? new Date()
  }

  function seedCaches(pins: readonly PersistedPin[]): void {
    for (const pin of pins) {
      const cacheKey = buildPoiCacheKey(pin)
      if (pin.poi_data) {
        enrichmentCache.set(cacheKey, pin.poi_data)
        if (pin.poi_data.tips) {
          tipsCache.set(pin.poi_data.fsq_id, [...pin.poi_data.tips])
        }
      }
    }
  }

  function replacePin(
    list: readonly PersistedPin[],
    pin: PersistedPin,
  ): PersistedPin[] {
    const next = [...list]
    const index = next.findIndex((candidate) => candidate.id === pin.id)
    if (index >= 0) {
      next.splice(index, 1, clonePin(pin))
      return next
    }
    next.push(clonePin(pin))
    return next
  }

  function removePin(
    list: readonly PersistedPin[],
    pinId: string,
  ): PersistedPin[] {
    return list.filter((candidate) => candidate.id !== pinId).map(clonePin)
  }

  async function loadPins(tripId: string): Promise<readonly PersistedPin[]> {
    loading.value = true
    error.value = null
    offlineFallbackUsed.value = false
    activeTripId.value = tripId

    try {
      const pins = await resolvePinRepository().findByTripId(tripId)
      if (activeTripId.value !== tripId) return []
      persistedPins.value = pins.map(clonePin)
      poiPins.value = pins.filter((pin) => pin.source === 'poi').map(clonePin)
      seedCaches(pins)
      pinsLoadedForTrip = tripId
      return persistedPins.value
    } catch (reason) {
      error.value =
        reason instanceof Error ? reason.message : 'Failed to load pins'
      throw reason
    } finally {
      loading.value = false
    }
  }

  async function searchPois(
    params: PinStoreSearchParams,
  ): Promise<readonly PersistedPin[]> {
    const tripId = params.tripId
    const searchKey = buildSearchKey(params)

    if (activeTripId.value !== tripId || pinsLoadedForTrip !== tripId) {
      await loadPins(tripId)
    }

    const thisSearchId = ++searchId
    searching.value = true
    hasSearched.value = true
    lastSearchState.value = 'loading'
    error.value = null
    offlineFallbackUsed.value = false

    try {
      if (!isOnline()) {
        const cached = searchCache.get(searchKey)
        // Saved places stay on the map, but they are no answer to this search.
        const shown =
          cached ?? persistedPins.value.filter((pin) => pin.source === 'poi')
        poiPins.value = shown.map(clonePin)
        offlineFallbackUsed.value = true
        lastSearchState.value = cached?.length ? 'results' : 'offline'
        return poiPins.value
      }

      // The same words in the same area need no second request.
      const known = searchCache.get(searchKey)
      if (known) {
        poiPins.value = known.map(clonePin)
        lastSearchState.value = known.length > 0 ? 'results' : 'empty'
        return poiPins.value
      }

      if (!searchLimit.take()) {
        poiPins.value = []
        lastSearchState.value = 'limited'
        return poiPins.value
      }

      const client = resolveOverpassClient()
      const source = resolvePoiSource()
      const candidates = await client.search(params)

      if (searchId !== thisSearchId) return []

      const resultPins: PersistedPin[] = []

      for (const candidate of candidates) {
        const basePin = candidateToPin(candidate, tripId, now)
        const cacheKey = buildPoiCacheKey(basePin)
        const cached = enrichmentCache.get(cacheKey) ?? null
        const enriched = await source.fetchEnrichment(
          cached ? { ...basePin, poi_data: cached } : basePin,
          candidate.location.name ?? basePin.location.name ?? null,
        )

        if (searchId !== thisSearchId) return []

        let nextPin = basePin
        if (enriched) {
          enrichmentCache.set(cacheKey, enriched)
          if (enriched.tips) {
            tipsCache.set(enriched.fsq_id, [...enriched.tips])
          }
          nextPin = {
            ...basePin,
            location: {
              ...basePin.location,
              name: enriched.name || basePin.location.name,
            },
            poi_data: enriched,
          }
        } else if (cached) {
          nextPin = {
            ...basePin,
            poi_data: cached,
          }
        }

        resultPins.push(clonePin(nextPin))
      }

      if (searchId !== thisSearchId) return []

      poiPins.value = resultPins
      lastSearchState.value = resultPins.length > 0 ? 'results' : 'empty'
      searchCache.set(searchKey, resultPins.map(clonePin))
      return poiPins.value
    } catch (reason) {
      if (searchId !== thisSearchId) return []
      logger.error('[map] The place search failed', reason)
      poiPins.value = persistedPins.value.filter((pin) => pin.source === 'poi')
      offlineFallbackUsed.value = true
      error.value = 'The search did not work. Try again.'
      lastSearchState.value = 'error'
      return poiPins.value
    } finally {
      searching.value = false
    }
  }

  function forgetTrip(tripId: string) {
    if (activeTripId.value !== tripId) return
    ++searchId
    activeTripId.value = null
    pinsLoadedForTrip = null
    persistedPins.value = []
    enrichmentCache.clear()
    tipsCache.clear()
    searchCache.clear()
    clearPoiSearch()
  }

  function clearPoiSearch(): void {
    hasSearched.value = false
    lastSearchState.value = 'idle'
    poiPins.value = []
    error.value = null
    offlineFallbackUsed.value = false
  }

  function getPin(pinId: string): PersistedPin | null {
    return (
      mergePinLists(persistedPins.value, poiPins.value).find(
        (pin) => pin.id === pinId,
      ) ?? null
    )
  }

  function getPinView(pinId: string): PinView | null {
    const pin = getPin(pinId)
    if (!pin) return null

    const cacheKey = buildPoiCacheKey(pin)
    const enrichment = pin.poi_data ?? enrichmentCache.get(cacheKey) ?? null
    const tips =
      enrichment?.tips ?? tipsCache.get(enrichment?.fsq_id ?? '') ?? []

    return {
      pin,
      enrichment,
      tips,
      cached: enrichment !== null || pin.source === 'poi',
    }
  }

  async function promotePoiToItinerary(
    params: PromotePoiParams,
  ): Promise<PromotePoiResult> {
    promoting.value = true
    error.value = null

    try {
      const tripId =
        params.tripId ?? activeTripId.value ?? params.pin.trip_id ?? null
      if (!tripId) {
        throw new Error('Trip ID is required to promote a POI')
      }

      const pin = params.pin
      const itemRepo = resolveItemRepository()
      const pinRepo = resolvePinRepository()
      const existingItems = await itemRepo.findByDayId(params.dayId)
      const sortOrder = params.sortOrder ?? existingItems.filter(Boolean).length
      const name = chooseLabel(pin)
      const locationName = chooseLocationName(pin)
      const locationAddress = pin.location.address ?? undefined
      const placeId = pin.poi_data?.fsq_id ?? pin.location.place_id

      const item: PersistedItem = {
        id: generateItemId(name),
        day_id: params.dayId,
        type: DEFAULT_CATEGORY,
        name,
        sort_order: sortOrder,
        location: {
          name: locationName,
          ...(locationAddress ? { address: locationAddress } : {}),
          lat: pin.location.lat,
          lng: pin.location.lng,
          ...(placeId ? { place_id: placeId } : {}),
        },
        ...(pin.poi_data?.categories[0]?.name
          ? { category: pin.poi_data.categories[0].name }
          : {}),
      }

      const savedPin = await pinRepo.addToDay(
        {
          ...clonePin(pin),
          trip_id: tripId,
          source: 'itinerary',
          day_id: params.dayId,
          sort_order: sortOrder,
          location: {
            ...pin.location,
            name: locationName,
            ...(locationAddress ? { address: locationAddress } : {}),
            ...(placeId ? { place_id: placeId } : {}),
          },
          poi_data: pin.poi_data ?? null,
        },
        item,
      )

      persistedPins.value = replacePin(persistedPins.value, savedPin)
      poiPins.value = removePin(poiPins.value, savedPin.id)

      const savedCacheKey = buildPoiCacheKey(savedPin)
      if (savedPin.poi_data) {
        enrichmentCache.set(savedCacheKey, savedPin.poi_data)
        if (savedPin.poi_data.tips) {
          tipsCache.set(savedPin.poi_data.fsq_id, [...savedPin.poi_data.tips])
        }
      }

      return {
        pin: savedPin,
        item,
      }
    } catch (reason) {
      error.value = saveError(reason, 'Failed to promote POI')
      throw reason
    } finally {
      promoting.value = false
    }
  }

  const allPins = computed(() =>
    mergePinLists(persistedPins.value, poiPins.value),
  )

  function reportSearchError(message: string): void {
    hasSearched.value = true
    lastSearchState.value = 'error'
    error.value = message
  }

  return {
    activeTripId,
    persistedPins,
    poiPins,
    allPins,
    loading,
    searching,
    promoting,
    error,
    offlineFallbackUsed,
    hasSearched,
    lastSearchState,
    loadPins,
    searchPois,
    getPin,
    getPinView,
    promotePoiToItinerary,
    clearPoiSearch,
    forgetTrip,
    reportSearchError,
  }
}

export const usePinStore = defineStore('pin-store', () => createPinStore())
