/** Synthetic local data for the two phone walks. No server or real session. */
import { cacheKey } from '@/shared/cache-key'
import type { Copies } from './check-copies'

const trips = ['portugal-sample', 'second']
const key = (id: string) => 'tabiki:saved-map:' + id
const tile = () => cacheKey('/__map/0/0/0')

/** One tile per trip, as in delete-trip.spec.ts. No map server is involved. */
export async function saveMaps() {
  if (navigator.onLine) throw new Error('The samples need flight mode.')
  for (const trip of trips) {
    const cache = 'tabiki-map-' + trip + ':' + crypto.randomUUID()
    const headers = { 'Content-Length': String(trip.length) }
    await (
      await caches.open(cache)
    ).put(tile(), new Response(trip, { headers }))
    localStorage.setItem(
      key(trip),
      JSON.stringify({
        trip,
        cache,
        persistent: true,
        tiles: ['0/0/0'],
        lengths: [trip.length],
        maxZoom: 14,
        overviewZoom: 0,
        stops: [],
        styleVersion: 1,
        version: '20261220_080001_pt',
        storageBytes: trip.length,
        downloadBytes: trip.length,
        metadataBytes: null,
        savedAt: '2026-12-27T09:00:00Z',
      }),
    )
  }
}

/** Read a named cache without opening or creating it. */
export async function checkMaps(left: Copies) {
  const maps = new Set(
    (await caches.keys()).filter((name) => name.startsWith('tabiki-map-')),
  )
  for (const trip of trips) {
    const record = localStorage.getItem(key(trip))
    if (left === 'both' || left === trip) {
      if (!record) throw new Error('Missing map of ' + trip)
      const { cache } = JSON.parse(record)
      if (!maps.delete(cache) || !cache.startsWith('tabiki-map-' + trip + ':'))
        throw new Error('Missing cache of ' + trip)
      const saved = await caches.match(tile(), { cacheName: cache })
      if (
        !saved?.ok ||
        saved.headers.get('Content-Length') !== String(trip.length) ||
        (await saved.text()) !== trip
      )
        throw new Error('Wrong tile for ' + trip)
    } else if (record !== null)
      throw new Error('The map record stayed for ' + trip)
  }
  if (maps.size) throw new Error('A map cache stayed on the phone.')
}

export function sampleSession() {
  if (navigator.onLine) throw new Error('The samples need flight mode.')
  // No account and no shared trip. This empty test session only shows the extra choice.
  localStorage.setItem(
    'tabiki.lastBackupTrips',
    JSON.stringify([
      { id: 'second', name: 'Other sample', date: '2027-01-01', link: null },
    ]),
  )
  localStorage.setItem(
    'tabiki:planner-session',
    JSON.stringify({
      plannerId: 'sample',
      email: '',
      signInId: '',
      refreshToken: '',
    }),
  )
}

export function checkSession(present: boolean) {
  for (const name of ['tabiki.lastBackupTrips', 'tabiki:planner-session']) {
    if ((localStorage.getItem(name) !== null) !== present)
      throw new Error('Check the backup list and the test sign-in.')
  }
}
