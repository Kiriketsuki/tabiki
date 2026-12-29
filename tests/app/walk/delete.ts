/** The same taps and disk checks inside the Android and iPhone web views. */
import { phoneFiles } from '@/domains/booking/services/phone-files'
import { cacheKey } from '@/shared/cache-key'
import { tripDatabase } from '@/shared/db/PhoneSqliteAdapter'
import { checkCopies, type Copies } from './check-copies'
import { openTrip, tap, text, until } from './controls'

const trips = ['portugal-sample', 'second']
const key = (id: string) => 'tabiki:saved-map:' + id
const tile = () => cacheKey('/__map/0/0/0')
const all = 'Delete all trips'
const question = '[role="group"][aria-label="Delete all trips?"]'

/** One tile per trip, as in delete-trip.spec.ts. No map server is involved. */
async function saveMaps() {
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

async function checkFiles(left: Copies) {
  if (navigator.onLine) throw new Error('The delete walk needs flight mode.')
  const files = phoneFiles()
  await checkCopies(left, {
    rows: async (sql) => (await tripDatabase.run({ sql, values: [] })).rows,
    get: files.get,
    paths: files.paths,
  })
}

/** Check the surviving files before any map check or a new install. */
export const checkKeptFiles = () => checkFiles('second')

async function check(left: Copies) {
  await checkFiles(left)
  const maps = new Set(
    (await caches.keys()).filter((name) => name.startsWith('tabiki-map-')),
  )
  for (const trip of trips) {
    const record = localStorage.getItem(key(trip))
    if (left === 'both' || left === trip) {
      if (!record) throw new Error('Missing map of ' + trip)
      const { cache } = JSON.parse(record)
      if (!maps.delete(cache)) throw new Error('Missing cache of ' + trip)
      const saved = await (await caches.open(cache)).match(tile())
      if (
        saved?.headers.get('Content-Length') !== String(trip.length) ||
        (await saved.text()) !== trip
      )
        throw new Error('Wrong tile for ' + trip)
    } else if (record) throw new Error('The map record stayed for ' + trip)
  }
  if (maps.size) throw new Error('A map cache stayed on the phone.')
}

/** The test starts in Settings, after the restore of twoTrips(). */
export async function prepareTrips() {
  await text('restored 2 trips')
  await tap('Dark', '.settings__colours')
  await until(
    'the saved theme',
    () => localStorage.getItem('trkip:theme') === 'dark',
  )
  await saveMaps()
}

export const checkBoth = () => check('both')
export const checkSecond = () => check('second')

export async function deleteOne() {
  await prepareTrips()
  await removeFirstTrip()
}

export async function removeFirstTrip() {
  await openTrip()
  const edit = await until('the trip name', () =>
    document.querySelector<HTMLElement>('.trip-detail__banner--tappable'),
  )
  edit.click()
  await tap('Delete trip')
  await text('7 days, 40 stops, 3 bookings, 1 file and the saved map')
  await tap('Keep trip')
  await until(
    'the edit after cancel',
    () => !document.querySelector('[aria-label="Delete “Portugal Sample”?"]'),
  )
  await check('both')
  await tap('Delete trip')
  await tap(
    'Delete trip',
    '[role="group"][aria-label="Delete “Portugal Sample”?"]',
  )
  await otherTrip()
}

async function otherTrip() {
  await until(
    'only the second trip',
    () =>
      document.querySelector('[data-trip-id="second"]') &&
      !document.querySelector('[data-trip-id="portugal-sample"]'),
  )
  await check('second')
}

/** Run after a complete stop. Leave the final question for the phone driver. */
export async function askToDeleteAll() {
  await otherTrip()
  await tap('Settings')
  await tap(all)
  await tap('Keep my trips', question)
  await until(
    'the end of the question',
    () => !document.querySelector(question),
  )
  await check('second')
  await (
    await caches.open('old-trip-files')
  ).put(cacheKey('/old.pdf'), new Response('old ticket'))
  if (navigator.storage?.getDirectory) {
    const root = await navigator.storage.getDirectory()
    const old = await root.getDirectoryHandle('trkip-bookings', {
      create: true,
    })
    await old.getFileHandle('old.pdf', { create: true })
  }
  await tap(all)
  await until('the last question', () => document.querySelector(question))
}

export const confirmDelete = () => tap(all, question)

export async function afterDelete() {
  // Wait for the router to finish the reload in Settings before leaving it.
  await tap('Trips')
  await text('No trips yet.')
  await check('none')
  if (localStorage.getItem('trkip:theme') !== 'dark')
    throw new Error('Lost the theme.')
  if (await caches.has('old-trip-files'))
    throw new Error('The old cache stayed.')
  if (navigator.storage?.getDirectory) {
    const root = await navigator.storage.getDirectory()
    try {
      await root.getDirectoryHandle('trkip-bookings')
      throw new Error('The old ticket stayed.')
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'NotFoundError'))
        throw error
    }
  }
}
