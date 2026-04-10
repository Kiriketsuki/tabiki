import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

export type TileRegionStatus =
  | 'remote'
  | 'downloading'
  | 'available'
  | 'expired'

export interface TileRegion {
  readonly id: string
  readonly tripId: string
  readonly name: string
  readonly bbox: readonly [number, number, number, number]
  readonly zoomMin: number
  readonly zoomMax: number
  readonly pmtilesUrl: string
  readonly bytesEstimate: number
  readonly status: TileRegionStatus
  readonly downloadedAt: string | null
  readonly expiresAt: string
}

interface TileRegionSeed {
  readonly id?: string
  readonly tripId: string
  readonly name: string
  readonly bbox: readonly [number, number, number, number]
  readonly zoomMin?: number
  readonly zoomMax?: number
  readonly pmtilesUrl: string
  readonly bytesEstimate?: number
  readonly expiresAt: string
}

interface StoredTileState {
  readonly regions: Record<string, TileRegion>
}

export const TILE_STORAGE_KEY = 'trkip:map-tiles'
const CACHE_NAME = 'trkip-map-tiles'

const VALID_TILE_STATUSES = new Set<TileRegionStatus>([
  'remote',
  'downloading',
  'available',
  'expired',
])

function isExpired(expiresAt: string, now = new Date()): boolean {
  return new Date(expiresAt).getTime() <= now.getTime()
}

function isValidTileUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function readStoredState(): StoredTileState {
  if (typeof localStorage === 'undefined') {
    return { regions: {} }
  }

  try {
    const raw = localStorage.getItem(TILE_STORAGE_KEY)
    if (!raw) return { regions: {} }

    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) {
      return { regions: {} }
    }

    const regions = (parsed as Record<string, unknown>).regions
    if (typeof regions !== 'object' || regions === null) {
      return { regions: {} }
    }

    const next: Record<string, TileRegion> = {}
    for (const [tripId, candidate] of Object.entries(
      regions as Record<string, unknown>,
    )) {
      if (typeof candidate !== 'object' || candidate === null) continue
      const region = candidate as Record<string, unknown>
      const bbox = region.bbox
      if (
        !Array.isArray(bbox) ||
        bbox.length !== 4 ||
        !bbox.every(
          (value) => typeof value === 'number' && Number.isFinite(value),
        ) ||
        typeof region.id !== 'string' ||
        typeof region.name !== 'string' ||
        typeof region.zoomMin !== 'number' ||
        typeof region.zoomMax !== 'number' ||
        typeof region.pmtilesUrl !== 'string' ||
        typeof region.bytesEstimate !== 'number' ||
        typeof region.status !== 'string' ||
        !VALID_TILE_STATUSES.has(region.status as TileRegionStatus) ||
        typeof region.expiresAt !== 'string'
      ) {
        continue
      }

      next[tripId] = {
        id: region.id,
        tripId,
        name: region.name,
        bbox: bbox as unknown as readonly [number, number, number, number],
        zoomMin: region.zoomMin,
        zoomMax: region.zoomMax,
        pmtilesUrl: region.pmtilesUrl,
        bytesEstimate: region.bytesEstimate,
        status: region.status as TileRegionStatus,
        downloadedAt:
          typeof region.downloadedAt === 'string' ? region.downloadedAt : null,
        expiresAt: region.expiresAt,
      }
    }

    return { regions: next }
  } catch {
    return { regions: {} }
  }
}

function writeStoredState(state: StoredTileState): void {
  if (typeof localStorage === 'undefined') {
    return
  }

  try {
    localStorage.setItem(TILE_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Ignore storage failures; the map can still function in-session.
  }
}

function makeRegionId(tripId: string): string {
  return `map-region:${tripId}`
}

export function useTileManagerStore() {
  return tileManagerStore()
}

export const tileManagerStore = defineStore('tile-manager', () => {
  const stored = readStoredState()
  const regions = ref<Record<string, TileRegion>>(stored.regions)
  const currentError = ref<string | null>(null)

  function persist(): void {
    writeStoredState({ regions: regions.value })
  }

  function pruneExpired(now = new Date()): void {
    const next: Record<string, TileRegion> = {}
    let mutated = false

    for (const [tripId, region] of Object.entries(regions.value)) {
      if (isExpired(region.expiresAt, now)) {
        mutated = true
        continue
      }
      next[tripId] = region
    }

    if (mutated) {
      regions.value = next
      persist()
    }
  }

  function registerTripRegion(seed: TileRegionSeed): TileRegion {
    if (!isValidTileUrl(seed.pmtilesUrl)) {
      throw new Error('Invalid tile URL: only HTTPS URLs are allowed')
    }

    const existing = regions.value[seed.tripId]
    const expired = isExpired(seed.expiresAt)
    const region: TileRegion = {
      id: seed.id ?? makeRegionId(seed.tripId),
      tripId: seed.tripId,
      name: seed.name,
      bbox: seed.bbox,
      zoomMin: seed.zoomMin ?? 0,
      zoomMax: seed.zoomMax ?? 14,
      pmtilesUrl: seed.pmtilesUrl,
      bytesEstimate: seed.bytesEstimate ?? existing?.bytesEstimate ?? 0,
      status: expired
        ? 'expired'
        : existing && existing.pmtilesUrl === seed.pmtilesUrl
          ? existing.status
          : 'remote',
      downloadedAt:
        existing && existing.pmtilesUrl === seed.pmtilesUrl
          ? existing.downloadedAt
          : null,
      expiresAt: seed.expiresAt,
    }

    regions.value = {
      ...regions.value,
      [seed.tripId]: region,
    }
    persist()
    return region
  }

  function getRegion(tripId: string): TileRegion | null {
    pruneExpired()
    return regions.value[tripId] ?? null
  }

  function needsConsent(tripId: string): boolean {
    const region = getRegion(tripId)
    return region ? region.status === 'remote' : false
  }

  function hasCachedTiles(tripId: string): boolean {
    const region = getRegion(tripId)
    if (!region) return false
    return region.status === 'available'
  }

  async function downloadRegion(tripId: string): Promise<TileRegion | null> {
    const region = getRegion(tripId)
    if (!region) return null
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      currentError.value = 'Cannot download map tiles while offline'
      return region
    }

    if (!isValidTileUrl(region.pmtilesUrl)) {
      currentError.value = 'Invalid tile URL: only HTTPS URLs are allowed'
      return region
    }

    currentError.value = null
    const downloading: TileRegion = { ...region, status: 'downloading' }
    regions.value = { ...regions.value, [tripId]: downloading }
    persist()

    try {
      const response = await fetch(region.pmtilesUrl, { cache: 'reload' })
      if (!response.ok) {
        throw new Error(`Tile download failed with ${response.status}`)
      }

      if (typeof window !== 'undefined' && 'caches' in window) {
        const cache = await caches.open(CACHE_NAME)
        await cache.put(region.pmtilesUrl, response)
      }

      const available: TileRegion = {
        ...region,
        status: 'available',
        downloadedAt: new Date().toISOString(),
      }
      regions.value = { ...regions.value, [tripId]: available }
      persist()
      return available
    } catch (error) {
      currentError.value =
        error instanceof Error ? error.message : 'Failed to download tiles'
      regions.value = { ...regions.value, [tripId]: region }
      persist()
      return region
    }
  }

  async function restoreCachedRegion(
    tripId: string,
  ): Promise<TileRegion | null> {
    const region = getRegion(tripId)
    if (!region) return null
    if (typeof window === 'undefined' || !('caches' in window)) return region

    const cache = await caches.open(CACHE_NAME)
    const cached = await cache.match(region.pmtilesUrl)
    if (!cached) return region

    const available: TileRegion = {
      ...region,
      status: 'available',
      downloadedAt: region.downloadedAt ?? new Date().toISOString(),
    }
    regions.value = { ...regions.value, [tripId]: available }
    persist()
    return available
  }

  async function clearRegion(tripId: string): Promise<void> {
    if (!(tripId in regions.value)) return

    if (typeof window !== 'undefined' && 'caches' in window) {
      const cache = await caches.open(CACHE_NAME)
      const region = regions.value[tripId]
      await cache.delete(region.pmtilesUrl)
    }

    const next = { ...regions.value }
    delete next[tripId]
    regions.value = next
    persist()
  }

  const availableRegions = computed(() =>
    Object.values(regions.value).filter(
      (region) => region.status === 'available',
    ),
  )

  const isOfflineReady = computed(() => availableRegions.value.length > 0)

  pruneExpired()

  return {
    regions,
    currentError,
    availableRegions,
    isOfflineReady,
    pruneExpired,
    registerTripRegion,
    getRegion,
    needsConsent,
    hasCachedTiles,
    downloadRegion,
    restoreCachedRegion,
    clearRegion,
  }
})
