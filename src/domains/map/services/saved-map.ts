import { requestLock } from '@/shared/page-away'
import { forgetWalks } from '@/domains/route/services/saved-walks'
import { cacheKey } from '@/shared/cache-key'
import { MAP_PREFIX } from './map-notes'
import { areTripsKept, askToKeepTrips } from '@/shared/db/persistent-storage'
import { isPhoneApp } from '@/shared/phone-app'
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
  readonly persistent: boolean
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

const storageKey = (trip: string) => MAP_PREFIX + trip
const prefix = (trip: string) => 'tabiki-map-' + encodeURIComponent(trip) + ':'

/** Accept only the exact spelling used for a saved map or an interrupted download. */
export function tripOfMapCache(name: string): string | undefined {
  const parts =
    /^tabiki-map-([^:]+):([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.exec(
      name,
    )
  if (!parts) return
  try {
    const id = decodeURIComponent(parts[1])
    if (prefix(id) + parts[2] === name) return id
  } catch {
    // Another cache can contain an incomplete percent escape.
  }
}

const localKey = (key: string) => cacheKey('/__map/' + key)
const positive = (value: number) => Number.isSafeInteger(value) && value > 0

/** Reads only the list of the saved tiles. `restoreMap` also checks the tiles. */
export function savedMapOf(trip: string): SavedMap | null {
  try {
    return current(trip)
  } catch {
    return null
  }
}

function current(trip: string): SavedMap | null {
  const data = localStorage.getItem(storageKey(trip))
  if (!data) return null
  try {
    const map = JSON.parse(data) as SavedMap
    if (
      map.trip !== trip ||
      typeof map.persistent !== 'boolean' ||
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

async function match(cache: Cache, key: string, size: number) {
  const response = await cache.match(localKey(key))
  return response?.status === 200 &&
    response.headers.get('Content-Length') === String(size)
    ? response
    : null
}

async function read(cache: Cache, key: string, size: number) {
  const response = await match(cache, key, size)
  if (!response) return null
  const data = await response.arrayBuffer()
  return data.byteLength === size ? data : null
}

/**
 * The key of a tile, from an address such as `tabiki-1://saved/14/7800/6133`.
 * Chrome before version 130 finds no path in an address with its own scheme.
 */
export function tileKeyOf(address: string): string {
  return address.split('/').slice(-3).join('/')
}

export async function readTile(map: SavedMap, key: string) {
  const index = map.tiles.indexOf(key)
  if (index < 0 || !(await caches.has(map.cache))) return null
  return read(await caches.open(map.cache), key, map.lengths[index])
}

async function complete(
  map: SavedMap,
  check: 'headers' | 'bodies',
  signal?: AbortSignal,
) {
  if (!(await caches.has(map.cache))) return false
  const cache = await caches.open(map.cache)
  for (const [index, key] of map.tiles.entries()) {
    signal?.throwIfAborted()
    const verify = check === 'headers' ? match : read
    if (!(await verify(cache, key, map.lengths[index]))) return false
  }
  return caches.has(map.cache)
}

export async function restoreMap(
  trip: string,
  check: 'headers' | 'bodies' = 'headers',
) {
  try {
    const map = current(trip)
    return map &&
      (await complete(map, check)) &&
      current(trip)?.cache === map.cache
      ? map
      : null
  } catch {
    return null
  }
}

/**
 * Asks the browser to keep the map. The answer can come late or never, so the
 * save reads it only at the end.
 */
function askToKeep(): () => Promise<boolean> {
  // The phone database keeps trips. Its promise does not cover the web cache.
  if (isPhoneApp()) return () => Promise.resolve(false)
  let allowed = false
  void askToKeepTrips().then((answer) => (allowed = answer))
  return async () => allowed || (await areTripsKept())
}

async function checkSpace(bytes: number) {
  const storage = navigator.storage
  const { quota, usage } =
    (await storage?.estimate?.().catch(() => undefined)) ?? {}
  if (quota !== undefined && usage !== undefined && quota - usage < bytes)
    throw new DOMException(
      'Remove a saved map to free space.',
      'QuotaExceededError',
    )
}

export class MapBusy extends Error {}

// A download must not publish its result after the trip has gone.
const busy = new Set<string>()
export async function withMapAccess<T>(
  trip: string,
  work: () => Promise<T>,
): Promise<T> {
  if (globalThis.navigator?.locks) {
    return requestLock(prefix(trip), { ifAvailable: true }, (lock) => {
      if (!lock) throw new MapBusy()
      return work()
    })
  }
  if (busy.has(trip)) throw new MapBusy()
  busy.add(trip)
  try {
    return await work()
  } finally {
    busy.delete(trip)
  }
}

// Even an incomplete offline map still has a record to remove.
export function hasMapRecord(trip: string) {
  try {
    return localStorage.getItem(storageKey(trip)) !== null
  } catch {
    return false
  }
}

// Unlike removing a single map, deleting the trip also removes interrupted saves.
export async function forgetTripMap(trip: string, savedOnly = false) {
  await forgetMapTiles(trip, savedOnly)
  forgetWalks(trip)
}

/** A phone short of space can drop tiles and still keep the walking times. */
export async function forgetMapTiles(trip: string, savedOnly = true) {
  if (globalThis.caches) {
    for (const name of await caches.keys()) {
      if (!name.startsWith(prefix(trip))) continue
      if (!savedOnly || tripOfMapCache(name) === trip) await caches.delete(name)
    }
  }
  localStorage.removeItem(storageKey(trip))
}

export function saveMap(
  trip: string,
  area: SavedArea,
  options: DownloadOptions = {},
): Promise<SavedMap> {
  return withMapAccess(trip, () => downloadMap(trip, area, options))
}

async function downloadMap(
  trip: string,
  area: SavedArea,
  options: DownloadOptions = {},
): Promise<SavedMap> {
  options.signal?.throwIfAborted()
  if (!globalThis.caches) throw new Error('This browser cannot save maps.')
  // A page can close before its save reaches the manifest switch.
  for (const name of await caches.keys()) {
    if (name.startsWith(prefix(trip)) && name !== current(trip)?.cache)
      await caches.delete(name)
  }
  const keptByBrowser = askToKeep()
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
        await cache.put(
          localKey(key),
          new Response(data, {
            headers: { 'Content-Length': String(data.byteLength) },
          }),
        )
        lengths.set(key, data.byteLength)
      },
      options,
    )
    const map: SavedMap = {
      trip,
      cache: name,
      persistent: await keptByBrowser(),
      tiles,
      stops: area.stops,
      maxZoom: area.maxZoom,
      overviewZoom: area.overviewZoom,
      lengths: tiles.map((key) => lengths.get(key)!),
      ...stats,
      styleVersion: STYLE_VERSION,
      savedAt: new Date().toISOString(),
    }
    if (!(await complete(map, 'bodies', options.signal)))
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

// List only published maps. Other caches can belong to an unfinished save.
export async function savedMaps(): Promise<SavedMap[]> {
  const names = new Set(await caches.keys())
  const maps: SavedMap[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(MAP_PREFIX)) continue
    const map = current(key.slice(MAP_PREFIX.length))
    if (map && names.has(map.cache)) maps.push(map)
  }
  return maps.sort((a, b) => b.storageBytes - a.storageBytes)
}

export async function removeMap(map: SavedMap) {
  if (current(map.trip)?.cache !== map.cache) return false
  await caches.delete(map.cache)
  if (current(map.trip)?.cache !== map.cache) return false
  localStorage.removeItem(storageKey(map.trip))
  return true
}
