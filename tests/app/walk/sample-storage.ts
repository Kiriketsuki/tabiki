/** Synthetic local data for the two phone walks. No server or real session. */
import { rememberBackup } from '@/domains/trip-data/adapters/backup-notes'
import { cacheKey } from '@/shared/cache-key'
import { isSignInId, type PhoneDecisions } from '@/shared/phone-choices'
import type { Copies } from './check-copies'

const trips = ['portugal-sample', 'second']
const key = (id: string) => 'tabiki:saved-map:' + id
function samples(trip: string) {
  return [
    { tile: '0/0/0', body: trip },
    { tile: '1/1/0', body: trip + '-hill' },
  ]
}

/** Two distinct entries keep this small cache closer to the maps on a phone.
 * Give the new cache time to index its first entry. Never retry a missing tile. */
export async function saveMaps() {
  if (navigator.onLine) throw new Error('The samples need flight mode.')
  for (const trip of trips) {
    const cache = 'tabiki-map-' + trip + ':' + crypto.randomUUID()
    const map = await caches.open(cache)
    const entries = samples(trip)
    const lengths = entries.map(({ body }) => body.length)
    const size = lengths[0] + lengths[1]
    for (const [index, { tile, body }] of entries.entries()) {
      if (index) await new Promise((done) => setTimeout(done, 320))
      const headers = { 'Content-Length': String(body.length) }
      await map.put(cacheKey('/__map/' + tile), new Response(body, { headers }))
    }
    localStorage.setItem(
      key(trip),
      JSON.stringify({
        trip,
        cache,
        persistent: true,
        tiles: entries.map(({ tile }) => tile),
        lengths,
        maxZoom: 14,
        overviewZoom: 0,
        stops: [],
        styleVersion: 1,
        version: '20261220_080001_pt',
        storageBytes: size,
        downloadBytes: size,
        metadataBytes: null,
        savedAt: '2026-12-27T09:00:00Z',
      }),
    )
  }
}

async function checkTile(
  cache: string,
  trip: string,
  tile: string,
  text: string,
) {
  const saved = await caches.match(cacheKey('/__map/' + tile), {
    cacheName: cache,
  })
  if (!saved) throw new Error('Missing tile for ' + trip)
  if (saved.status !== 200) throw new Error('Failed tile for ' + trip)
  const expected = new TextEncoder().encode(text)
  if (saved.headers.get('Content-Length') !== String(expected.length))
    throw new Error('Wrong tile length for ' + trip)
  const body = new Uint8Array(await saved.arrayBuffer())
  if (
    body.length !== expected.length ||
    body.some((byte, index) => byte !== expected[index])
  )
    throw new Error('Wrong tile bytes for ' + trip)
}

/** Read a named cache without opening or creating it. */
export async function checkMaps(left: Copies) {
  const maps = new Set(
    (await caches.keys()).filter((name) => name.startsWith('tabiki-map-')),
  )
  for (const trip of trips) {
    const record = localStorage.getItem(key(trip))
    if (left === 'original' || left === trip) {
      if (!record) throw new Error('Missing map of ' + trip)
      const note = JSON.parse(record)
      const { cache } = note
      if (!maps.delete(cache) || !cache.startsWith('tabiki-map-' + trip + ':'))
        throw new Error('Missing cache of ' + trip)
      const entries = samples(trip)
      if (
        note.trip !== trip ||
        note.tiles?.length !== entries.length ||
        note.lengths?.length !== entries.length
      )
        throw new Error('Wrong map record for ' + trip)
      for (const [i, { tile, body }] of entries.entries()) {
        if (note.tiles[i] !== tile || note.lengths[i] !== body.length)
          throw new Error('Wrong map entry for ' + trip)
        await checkTile(cache, trip, tile, body)
      }
    } else if (record !== null)
      throw new Error('The map record stayed for ' + trip)
  }
  if (maps.size) throw new Error('A map cache stayed on the phone.')
}

const date = String(Date.UTC(2025, 0, 1))
const backup = [
  { id: 'second', name: 'Other sample', date: '2027-01-01', link: null },
]
const session = (signInId: string) =>
  JSON.stringify({ plannerId: 'sample', email: '', signInId, refreshToken: '' })

/** Install an empty test session before the two cold starts. No credentials. */
export async function sampleSession(phone: PhoneDecisions) {
  if (navigator.onLine) throw new Error('The samples need flight mode.')
  const before = await phone.choices({})
  if ('full' in before || before.generation !== '0' || before.signInId !== '-')
    throw new Error('The test needs a fresh phone.')
  const signInId = crypto.randomUUID()
  const saved = await phone.choose({ revision: before.revision, signInId })
  if (
    'full' in saved ||
    saved.signInId !== signInId ||
    saved.revision === before.revision ||
    saved.generation !== before.generation
  )
    throw new Error('The phone did not save the test sign-in.')
  rememberBackup(date, backup, true)
  localStorage.setItem('tabiki:planner-session', session(signInId))
}

export async function checkSession(present: boolean, phone: PhoneDecisions) {
  const choice = await phone.choices({})
  if (
    'full' in choice ||
    (present
      ? !isSignInId(choice.signInId) || choice.generation !== '0'
      : choice.signInId !== '-' || !isSignInId(choice.generation)) ||
    localStorage.getItem('tabiki:planner-session') !==
      (present ? session(choice.signInId) : null)
  )
    throw new Error('Check the test sign-in on the page and phone.')
  if (
    localStorage.getItem('tabiki.lastBackupTrips') !==
      (present ? JSON.stringify(backup) : null) ||
    localStorage.getItem('tabiki.lastBackup') !== date ||
    localStorage.getItem('tabiki.confirmedBackup') !== date
  )
    throw new Error('Check the backup list and date.')
}
