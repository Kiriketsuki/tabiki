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

/**
 * The name counts the saves of this map, because the clock of a phone can go back, and
 * because the phone can give the name of a cache that it cannot read. Version 8 of a UUID
 * is free for such a use. The names of older app versions have version 4, so they count as 0.
 */
function nameOf(trip: string, turn: number): string {
  const id = crypto.randomUUID()
  const count = turn.toString(16).padStart(8, '0')
  return `${prefix(trip)}${count}${id.slice(8, 14)}8${id.slice(15)}`
}
const turnOf = (cache: string) =>
  parseInt(/:([a-f0-9]{8})-[a-f0-9]{4}-8[^:]*$/.exec(cache)?.[1] ?? '0', 16)

const localKey = (key: string) => cacheKey('/__map/' + key)
/**
 * The phone writes localStorage to its disk up to a second late, and it can end the app
 * before that. The tiles are on the disk at once. So the list stands beside them too (#681).
 */
const LIST = 'list'
const positive = (value: number) => Number.isSafeInteger(value) && value > 0

/**
 * Reads only the list in localStorage. `restoreMap` also checks the tiles, and it finds a
 * map that lost this list.
 */
export function savedMapOf(trip: string): SavedMap | null {
  try {
    return current(trip)
  } catch {
    return null
  }
}

function current(trip: string): SavedMap | null {
  return listOf(trip, localStorage.getItem(storageKey(trip)))
}

function listOf(trip: string, data: string | null): SavedMap | null {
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

/**
 * Never opens the cache for a read. The map can go away in the same moment, and `open`
 * would then make its cache again.
 */
const entryOf = (name: string, key: string) =>
  caches.match(localKey(key), { cacheName: name })

async function match(name: string, key: string, size: number) {
  const response = await entryOf(name, key)
  return response?.status === 200 &&
    response.headers.get('Content-Length') === String(size)
    ? response
    : null
}

async function read(name: string, key: string, size: number) {
  const response = await match(name, key, size)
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
  return index < 0 ? null : read(map.cache, key, map.lengths[index])
}

async function complete(
  map: SavedMap,
  check: 'headers' | 'bodies',
  signal?: AbortSignal,
) {
  if (!(await caches.has(map.cache))) return false
  for (const [index, key] of map.tiles.entries()) {
    signal?.throwIfAborted()
    const verify = check === 'headers' ? match : read
    if (!(await verify(map.cache, key, map.lengths[index]))) return false
  }
  return caches.has(map.cache)
}

/**
 * The list beside the tiles comes last. So a download that did not end has none. Nobody can
 * use a copy with a damaged list, so it counts like such a download.
 */
async function listBeside(trip: string, name: string) {
  if (tripOfMapCache(name) !== trip) return null
  const response = await entryOf(name, LIST)
  if (!response) return null
  const map = listOf(trip, await response.text())
  return map?.cache === name ? map : null
}

const cachesOf = async (trip: string) =>
  (await caches.keys()).filter((name) => name.startsWith(prefix(trip)))

interface Copies {
  /** Each copy with a readable list, the last save first. */
  readonly maps: readonly SavedMap[]
  /** Each cache whose download ended. A failed read counts too, because nobody knows. */
  readonly finished: readonly string[]
  readonly isSure: boolean
}

const timeOf = (map: SavedMap) => Date.parse(map.savedAt)

async function copiesOf(trip: string): Promise<Copies> {
  const noted = current(trip)
  const maps: SavedMap[] = []
  const finished: string[] = []
  let isSure = true
  for (const name of await cachesOf(trip)) {
    try {
      // A map of an older version has only the list in localStorage.
      const map = name === noted?.cache ? noted : await listBeside(trip, name)
      if (!map) continue
      maps.push(map)
    } catch {
      isSure = false
    }
    finished.push(name)
  }
  maps.sort(
    (a, b) => turnOf(b.cache) - turnOf(a.cache) || timeOf(b) - timeOf(a),
  )
  return { maps, finished, isSure }
}

type Check = 'headers' | 'bodies'

/**
 * Chooses the last save with every tile. The list in localStorage can name another one. A
 * map that lacks a tile still needs space, so it is the answer when no copy is whole.
 */
async function look(trip: string, check: Check) {
  const { maps, finished, ...copies } = await copiesOf(trip)
  let { isSure } = copies
  // Two copies mean that a save or a delete broke off. Then only a full check counts.
  const full = finished.length > 1 ? 'bodies' : check
  for (const map of maps) {
    try {
      if (await complete(map, full))
        return { map, isWhole: true, finished, isSure }
    } catch {
      // One copy that the phone cannot read must not hide a good one.
      isSure = false
    }
  }
  return { map: maps.at(0), isWhole: false, finished, isSure }
}

/** One failed read can hide a map, and a second try is often enough. */
async function choose(trip: string, check: Check = 'headers') {
  const answer = await look(trip, check)
  return answer.isSure ? answer : look(trip, check)
}

const writeList = (map: SavedMap) =>
  localStorage.setItem(storageKey(map.trip), JSON.stringify(map))

/** Writes a lost list again, but never against a save or a delete that runs now. */
async function repairList(map: SavedMap, noted: SavedMap | null) {
  try {
    await withMapAccess(map.trip, async () => {
      const isSame = current(map.trip)?.cache === noted?.cache
      if (!isSame || !(await caches.has(map.cache))) return
      writeList(map)
      // "Delete all trips" does not wait for this lock.
      if (!(await caches.has(map.cache)))
        localStorage.removeItem(storageKey(map.trip))
    })
  } catch {
    // The map works without this list too. The next start tries again.
  }
}

export async function restoreMap(trip: string, check: Check = 'headers') {
  try {
    const noted = current(trip)
    const { map, isWhole } = await choose(trip, check)
    if (!map || !isWhole) return null
    const now = current(trip)?.cache
    if (now === map.cache) return map
    // Another save or a delete changed the map during this check.
    if (now !== noted?.cache) return null
    await repairList(map, noted)
    return (await caches.has(map.cache)) ? map : null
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

/** Looks for the tiles too, because the list in localStorage can be lost or old. */
export async function hasSavedMap(trip: string): Promise<boolean> {
  try {
    return (await copiesOf(trip)).finished.length > 0
  } catch {
    return hasMapRecord(trip)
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
  // A page can close before its save reaches the manifest switch. Only such a download goes
  // away here. Each finished copy stays until the new map is complete.
  let older = await copiesOf(trip)
  if (!older.isSure) older = await copiesOf(trip)
  for (const name of await cachesOf(trip)) {
    if (!older.finished.includes(name)) await caches.delete(name)
  }
  const keptByBrowser = askToKeep()
  await checkSpace(area.storageBytes)
  const previous = current(trip)
  const name = nameOf(trip, Math.max(0, ...older.finished.map(turnOf)) + 1)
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
    await cache.put(localKey(LIST), new Response(JSON.stringify(map)))
    options.signal?.throwIfAborted()
    if (previous?.cache !== current(trip)?.cache)
      throw new Error('The saved map changed during the download.')
    writeList(map)
    // After the switch a cleanup failure must never discard the active copy.
    for (const copy of older.finished)
      await caches.delete(copy).catch(() => false)
    return map
  } catch (error) {
    await caches.delete(name).catch(() => false)
    throw error
  }
}

// List only published maps. Other caches can belong to an unfinished save.
export async function savedMaps(): Promise<SavedMap[]> {
  const names = await caches.keys()
  const trips = new Set(names.flatMap((name) => tripOfMapCache(name) ?? []))
  const maps: SavedMap[] = []
  for (const trip of trips) {
    const { map } = await choose(trip)
    if (map) maps.push(map)
  }
  return maps.sort((a, b) => b.storageBytes - a.storageBytes)
}

/**
 * Removes each finished copy of this map, so that none of them can come back. False means
 * that another map took its place. A download in another window has no list yet, so it stays.
 */
export function removeMap({ trip, cache }: SavedMap): Promise<boolean> {
  return withMapAccess(trip, async () => {
    const { map, finished, isSure } = await choose(trip)
    if (map?.cache !== cache) return false
    // The copy without an answer can be a newer map.
    if (!isSure && finished.length > 1)
      throw new Error('A copy of this map gives no answer.')
    for (const name of finished) {
      if (name !== cache) await caches.delete(name)
    }
    await caches.delete(cache)
    // A browser without locks can finish another save in the meantime.
    const named = current(trip)?.cache
    if (!named || !(await caches.has(named)))
      localStorage.removeItem(storageKey(trip))
    return true
  })
}
