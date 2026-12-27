import {
  MAX_OVERVIEW_ZOOM,
  MAX_TILES,
  validStop,
  type SavedArea,
  type Stop,
} from './saved-area'
import {
  downloadTiles,
  MAX_BYTES,
  validTile,
  validVersion,
  type DownloadOptions,
} from './tile-download'

export const STYLE_VERSION = 1
export interface SavedMap {
  readonly trip: string
  readonly cache: string
  readonly stops: readonly Stop[]
  readonly tiles: readonly string[]
  readonly lengths: readonly number[]
  readonly maxZoom: 13 | 14
  readonly overviewZoom: number
  readonly styleVersion: number
  readonly version: string
  readonly storageBytes: number
  readonly downloadBytes: number
  readonly metadataBytes: number | null
  readonly savedAt: string
}

const storageKey = (trip: string) => 'tabiki:saved-map:' + trip
const prefix = (trip: string) => 'tabiki-map-' + encodeURIComponent(trip) + ':'
const localKey = (key: string) => new URL('/__map/' + key, location.origin).href
const positive = (value: number) => Number.isSafeInteger(value) && value > 0

function current(trip: string): SavedMap | null {
  const data = localStorage.getItem(storageKey(trip))
  if (!data) return null
  try {
    const map = JSON.parse(data) as SavedMap
    if (
      map.trip !== trip ||
      map.styleVersion !== STYLE_VERSION ||
      !validVersion(map.version) ||
      typeof map.cache !== 'string' ||
      !map.cache.startsWith(prefix(trip)) ||
      !/^[a-f0-9-]{36}$/.test(map.cache.slice(prefix(trip).length)) ||
      !Array.isArray(map.stops) ||
      !map.stops.every(validStop) ||
      !Array.isArray(map.tiles) ||
      !map.tiles.length ||
      map.tiles.length > MAX_TILES ||
      !map.tiles.every(validTile) ||
      new Set(map.tiles).size !== map.tiles.length ||
      !Array.isArray(map.lengths) ||
      map.lengths.length !== map.tiles.length ||
      !map.lengths.every((size) => size === 0 || positive(size)) ||
      map.lengths.reduce((a, b) => a + b, 0) !== map.storageBytes ||
      !positive(map.downloadBytes) ||
      map.downloadBytes > MAX_BYTES ||
      !(map.metadataBytes === null || positive(map.metadataBytes)) ||
      ![13, 14].includes(map.maxZoom) ||
      !Number.isInteger(map.overviewZoom) ||
      map.overviewZoom < 0 ||
      map.overviewZoom > MAX_OVERVIEW_ZOOM ||
      !Number.isFinite(Date.parse(map.savedAt))
    )
      return null
    return map
  } catch {
    return null
  }
}

async function read(cache: Cache, key: string, size: number) {
  const response = await cache.match(localKey(key))
  if (response?.status !== 200) return null
  const data = await response.arrayBuffer()
  return data.byteLength === size ? data : null
}

export async function readTile(map: SavedMap, key: string) {
  const index = map.tiles.indexOf(key)
  if (index < 0 || !(await caches.has(map.cache))) return null
  return read(await caches.open(map.cache), key, map.lengths[index])
}

async function complete(map: SavedMap, signal?: AbortSignal) {
  if (!(await caches.has(map.cache))) return false
  const cache = await caches.open(map.cache)
  for (const [index, key] of map.tiles.entries()) {
    signal?.throwIfAborted()
    if (!(await read(cache, key, map.lengths[index]))) return false
  }
  return true
}

export async function restoreMap(trip: string) {
  try {
    const map = current(trip)
    return map && (await complete(map)) && current(trip)?.cache === map.cache
      ? map
      : null
  } catch {
    return null
  }
}

async function checkSpace(bytes: number) {
  const storage = navigator.storage
  if (!globalThis.caches || !storage)
    throw new Error('This browser cannot save maps.')
  if (
    storage.persist &&
    !(await storage.persisted?.()) &&
    !(await storage.persist())
  )
    throw new Error('The browser declined persistent storage.')
  const { quota, usage } = (await storage.estimate?.()) ?? {}
  if (quota !== undefined && usage !== undefined && quota - usage < bytes)
    throw new DOMException(
      'Remove a saved map to free space.',
      'QuotaExceededError',
    )
}

export async function saveMap(
  trip: string,
  area: SavedArea,
  options: DownloadOptions = {},
): Promise<SavedMap> {
  options.signal?.throwIfAborted()
  await checkSpace(area.storageBytes)
  const previous = current(trip)
  const name = prefix(trip) + crypto.randomUUID()
  const cache = await caches.open(name)
  const tiles = [...area.tiles]
  const lengths = new Map<string, number>()
  try {
    const stats = await downloadTiles(
      tiles,
      async (key, data) => {
        await cache.put(localKey(key), new Response(data))
        lengths.set(key, data.byteLength)
      },
      options,
    )
    const map: SavedMap = {
      trip,
      cache: name,
      tiles,
      stops: area.stops,
      maxZoom: area.maxZoom,
      overviewZoom: area.overviewZoom,
      lengths: tiles.map((key) => lengths.get(key)!),
      ...stats,
      styleVersion: STYLE_VERSION,
      savedAt: new Date().toISOString(),
    }
    if (!(await complete(map, options.signal)))
      throw new Error('The saved map lacks a tile.')
    options.signal?.throwIfAborted()
    if (previous?.cache !== current(trip)?.cache)
      throw new Error('The saved map changed during the download.')
    localStorage.setItem(storageKey(trip), JSON.stringify(map))
    // After the switch a cleanup failure must never discard the active copy.
    if (previous) await caches.delete(previous.cache).catch(() => false)
    return map
  } catch (error) {
    await caches.delete(name).catch(() => false)
    throw error
  }
}
