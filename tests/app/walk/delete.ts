/** The same taps and disk checks inside the Android and iPhone web views. */
import { phoneFiles } from '@/domains/booking/services/phone-files'
import { cacheKey } from '@/shared/cache-key'
import { tripDatabase } from '@/shared/db/PhoneSqliteAdapter'
import { checkCopies, type Copies } from './check-copies'
import { openTrip, tap, text, until } from './controls'
import {
  checkMaps,
  checkSession,
  sampleSession,
  saveMaps,
} from './sample-storage'

const all = 'Delete all trips'
const question = '[role="group"][aria-label="Delete all trips?"]'

async function check(left: Copies) {
  if (navigator.onLine) throw new Error('The delete walk needs flight mode.')
  const files = phoneFiles()
  await checkCopies(left, {
    rows: async (sql) => (await tripDatabase.run({ sql, values: [] })).rows,
    get: files.get,
    paths: files.paths,
  })
  await checkMaps(left)
}

/** The test starts in Settings, after the restore of twoTrips(). */
export async function prepareTrips() {
  await text('restored 2 trips')
  await tap('Dark', '.settings__colours')
  await until(
    'the saved theme',
    () => localStorage.getItem('trkip:theme') === 'dark',
  )
  await sampleSession(tripDatabase)
  await saveMaps()
  await tap('Trips')
  await checkBoth()
}

/** Run once before closing the app and again before the first delete. */
export async function checkBoth() {
  await until(
    'both sample trips',
    () =>
      document.querySelector('[data-trip-id="portugal-sample"]') &&
      document.querySelector('[data-trip-id="second"]'),
  )
  await check('original')
  await checkSession(true, tripDatabase)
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
  await check('original')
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
  await checkSession(true, tripDatabase)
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
  const signOut = await until('the sign-out choice', () =>
    document.querySelector<HTMLInputElement>(
      question + ' input[type="checkbox"]',
    ),
  )
  signOut.click()
  if (!signOut.checked) throw new Error('No sign-out choice.')
  await checkSession(true, tripDatabase)
}

export const confirmDelete = () => tap(all, question)

export async function afterDelete() {
  // Wait for the router to finish the reload in Settings before leaving it.
  await tap('Trips')
  await text('No trips yet.')
  await check('none')
  await checkSession(false, tripDatabase)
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
