import { expect, test, type Page } from '@playwright/test'
import { KEPT_NOTES } from '@/shared/db/delete-traces'
import { saveTiles, serveTiles } from '@test/helpers/map-tiles'
import { restoreTicket } from '@test/helpers/restore-ticket'

/** The number of tickets that the phone keeps. */
const tickets = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const opening = indexedDB.open('tabiki-attachments')
        opening.onerror = () => reject(new Error('The store does not open.'))
        // After the delete, the store can be missing. Then this makes no new one.
        opening.onupgradeneeded = () => {
          opening.transaction?.abort()
          opening.onerror = (event) => {
            event.preventDefault()
            resolve(0)
          }
        }
        opening.onsuccess = () => {
          const store = opening.result
          const counting = store.transaction('files').objectStore('files')
          counting.count().onsuccess = ({ target }) => {
            store.close()
            resolve((target as IDBRequest<number>).result)
          }
        }
      }),
  )

test('Issue 512: deletes all trips in a browser that cannot list its stores', async ({
  page,
  context,
}) => {
  // Firefox has this function from version 126 on.
  await context.addInitScript(() => {
    Reflect.deleteProperty(IDBFactory.prototype, 'databases')
  })
  await restoreTicket(page, 'ticket.pdf')
  expect(await tickets(page)).toBeGreaterThan(0)
  const second = await context.newPage()
  await second.goto('/')
  await expect(second.getByText('Portugal Sample').first()).toBeVisible()

  const answer = page.getByRole('button', { name: 'Delete all trips' })
  await answer.click()
  await answer.click()

  await expect(second.getByText('No trips yet.')).toBeVisible()
  await page.goto('/')
  await expect(page.getByText('No trips yet.')).toBeVisible()
  expect(await tickets(page)).toBe(0)
})

/** The text of everything that the browser holds, apart from the files of the app. */
const allStores = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const found: string[] = []
    const textOf = (value: unknown): string => {
      if (value instanceof ArrayBuffer) return textOf(new Uint8Array(value))
      if (ArrayBuffer.isView(value)) {
        const { buffer, byteOffset, byteLength } = value
        return new TextDecoder('latin1').decode(
          new Uint8Array(buffer, byteOffset, byteLength),
        )
      }
      if (value && typeof value === 'object')
        return Object.entries(value)
          .map(([key, each]) => `${key} ${textOf(each)}`)
          .join(' ')
      return String(value)
    }
    for (const notes of [localStorage, sessionStorage]) {
      for (const [key, value] of Object.entries(notes))
        found.push(`note ${key} ${value}`)
    }
    for (const name of await caches.keys()) {
      if (name.startsWith('workbox-')) continue
      const files = await (await caches.open(name)).keys()
      found.push(`cache ${name} ${files.map(({ url }) => url).join(' ')}`)
    }
    const list = async (folder: FileSystemDirectoryHandle, path: string) => {
      const entries = folder as FileSystemDirectoryHandle &
        AsyncIterable<[string, FileSystemHandle]>
      for await (const [name, entry] of entries) {
        found.push(`file ${path}/${name}`)
        if (entry.kind === 'directory')
          await list(entry as FileSystemDirectoryHandle, `${path}/${name}`)
      }
    }
    // The WebKit of the tests refuses the private folder.
    const root = await navigator.storage.getDirectory().catch(() => null)
    if (root) await list(root, '')
    for (const { name } of await indexedDB.databases()) {
      const store = await new Promise<IDBDatabase>((resolve, reject) => {
        const opening = indexedDB.open(name!)
        opening.onsuccess = () => resolve(opening.result)
        opening.onerror = () => reject(new Error('The store does not open.'))
      })
      for (const part of store.objectStoreNames) {
        const reading = store.transaction(part).objectStore(part)
        const ask = <T>(request: IDBRequest<T[]>) =>
          new Promise<T[]>((resolve, reject) => {
            request.onsuccess = () => resolve(request.result)
            request.onerror = () =>
              reject(new Error('The store does not answer.'))
          })
        // The key of a ticket is its path.
        const [keys, rows] = await Promise.all([
          ask(reading.getAllKeys()),
          ask(reading.getAll()),
        ])
        for (const [index, row] of rows.entries())
          found.push(
            `row ${name} ${part} ${textOf(keys[index])} ${textOf(row)}`,
          )
      }
      store.close()
    }
    return found.map((line) => line.replace(/[^ -~]+/g, ' ')).join('\n')
  })

/** Words of the sample trip: its name, a stop, its places, its ticket and its code. */
const TRIP_WORDS =
  /portugal|lisbon|arrive in|41\.14|-8\.61|ticket\.pdf|old\.pdf|trkip-bookings|EXAMPLE1/i

const lines = (text: string): string[] =>
  text
    .split('\n')
    .filter((line) => TRIP_WORDS.test(line))
    .map((line) => line.slice(0, 120))

test('Issue 519: no store holds a trace of a trip after the delete', async ({
  page,
  context,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await serveTiles(page)
  await restoreTicket(page, 'ticket.pdf')
  await saveTiles(page, 'portugal-sample', [{ lat: 41.1462, lng: -8.6119 }])
  await page.evaluate(() => {
    localStorage.setItem('trkip:theme', 'dark')
    localStorage.setItem('tabiki:walks:portugal-sample', '[]')
    localStorage.setItem('trkip:map:viewport:portugal-sample', '{}')
    sessionStorage.setItem('tabiki:page-load', '1 /trips/portugal-sample')
  })
  // These pages write their own notes about the trip.
  await page.goto('/trips/portugal-sample')
  await expect(page.getByText('Arrive in Lisbon').first()).toBeVisible()
  await page.goto('/trips/portugal-sample/today')
  await expect(page.locator('.today__day')).toBeVisible()
  // Another window still works on the trip. It writes until its last moment.
  const other = await context.newPage()
  await serveTiles(other)
  await other.goto('/trips/portugal-sample')
  await expect(other.getByText('Arrive in Lisbon').first()).toBeVisible()
  await other.evaluate(() => {
    const write = () => {
      localStorage.setItem('tabiki:seen-plan:portugal-sample', '["Lisbon"]')
      void caches.open('tabiki-map-portugal-sample:late')
    }
    setInterval(write, 5)
    window.addEventListener('pagehide', write)
  })

  await page.goto('/settings')
  await expect(page.getByLabel('Choose a backup')).toBeEnabled()
  const letters = page.getByRole('switch', { name: 'Plain letters for names' })
  await letters.press('Space')
  await expect(letters).toBeChecked()
  // The next start can write new times. No time or fault from this start may stay.
  await page.evaluate(() => {
    const before = 86400001
    localStorage.setItem(
      'tabiki:report',
      JSON.stringify({
        faults: [{ when: before, code: 'map', place: '' }],
        start: [before],
        save: [before],
        map: [before],
      }),
    )
  })
  // The app deletes an old ticket by itself when no booking names it. So this one comes
  // last. The WebKit of the tests refuses the private folder.
  if (browserName !== 'webkit')
    await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory()
      const files = await root.getDirectoryHandle('trkip-bookings', {
        create: true,
      })
      const booking = await files.getDirectoryHandle('new', { create: true })
      await booking.getFileHandle('old.pdf', { create: true })
    })
  const before = lines(await allStores(page)).join('\n')
  for (const trace of [
    'tabiki:saved-map:portugal-sample',
    'tabiki:seen-plan:portugal-sample',
    'cache tabiki-map-portugal-sample',
    'note tabiki:page-load',
    'row tabiki-vfs',
    'row tabiki-attachments',
    ...(browserName === 'webkit' ? [] : ['old.pdf']),
  ])
    expect(before).toContain(trace)

  const answer = page.getByRole('button', { name: 'Delete all trips' })
  await answer.click()
  const question = page.getByRole('group', { name: 'Delete all trips?' })
  await expect(question).toContainText('Your settings stay.')
  await Promise.all([
    page.waitForEvent('load', { timeout: 20_000 }),
    other.waitForEvent('load', { timeout: 20_000 }),
    answer.click(),
  ])

  await expect(page.getByLabel('Choose a backup')).toBeEnabled()
  await expect(letters).toBeChecked()
  await expect(other.getByText('Arrive in Lisbon')).toHaveCount(0, {
    timeout: 20_000,
  })
  // Opening a cache or database during the delete can create it again.
  // Wait for the last cache name to go before reading every store.
  await expect
    .poll(() => page.evaluate(() => caches.keys()), {
      timeout: 20_000,
    })
    .not.toContainEqual(expect.stringMatching(TRIP_WORDS))
  expect(lines(await allStores(page))).toEqual([])
  await page.goto('/')
  await expect(page.getByText('No trips yet.')).toBeVisible()
  await other.goto('/')
  await expect(other.getByText('No trips yet.')).toBeVisible()
  expect(lines(await allStores(page))).toEqual([])
  const notes = await page.evaluate(() => Object.keys(localStorage))
  expect(notes).toContain('trkip:theme')
  const report = await page.evaluate(() =>
    localStorage.getItem('tabiki:report'),
  )
  expect(report ?? '').not.toContain('86400001')
  // The trips page starts a fresh list and Tabiki can already have new times.
  const others = notes.filter(
    (key) =>
      !KEPT_NOTES.has(key) &&
      key !== 'tabiki:coming-trips' &&
      key !== 'tabiki:report',
  )
  expect(others).toEqual([])
})
