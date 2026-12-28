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

/** What the browser holds outside the database. */
const traces = (page: Page) =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const hasOldTickets = await root.getDirectoryHandle('trkip-bookings').then(
      () => true,
      () => false,
    )
    return {
      notes: Object.keys(localStorage),
      maps: (await caches.keys()).filter((name) => /map|ready/.test(name)),
      hasOldTickets,
    }
  })

test('Issue 519: only the choices of the person stay after the delete', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName === 'webkit',
    'This WebKit refuses the private folder of the oldest tickets.',
  )
  await page.setViewportSize({ width: 390, height: 664 })
  await serveTiles(page)
  await restoreTicket(page, 'ticket.pdf')
  await saveTiles(page, 'portugal-sample', [{ lat: 41.1462, lng: -8.6119 }])
  await page.evaluate(async () => {
    localStorage.setItem('trkip:theme', 'dark')
    const root = await navigator.storage.getDirectory()
    const files = await root.getDirectoryHandle('trkip-bookings', {
      create: true,
    })
    const booking = await files.getDirectoryHandle('old', { create: true })
    await booking.getFileHandle('old.pdf', { create: true })
  })
  // These pages write their own notes about the trip.
  await page.goto('/trips/portugal-sample')
  await expect(page.getByText('Arrive in Lisbon').first()).toBeVisible()
  await page.goto('/trips/portugal-sample/today')
  await expect(page.locator('.today__day')).toBeVisible()
  await page.goto('/settings')
  const before = await traces(page)
  expect(before.hasOldTickets).toBe(true)
  expect(before.maps.length).toBeGreaterThan(0)
  expect(before.notes).toContain('tabiki:saved-map:portugal-sample')

  const answer = page.getByRole('button', { name: 'Delete all trips' })
  await answer.click()
  const question = page.getByRole('group', { name: 'Delete all trips?' })
  await expect(question).toContainText('Your settings stay.')
  await answer.click()

  await expect
    .poll(async () => (await traces(page).catch(() => before)).hasOldTickets)
    .toBe(false)
  await page.goto('/')
  await expect(page.getByText('No trips yet.')).toBeVisible()
  const { notes, maps } = await traces(page)
  expect(maps).toEqual([])
  // The page of the trips writes an empty list of coming trips again.
  expect(
    notes.filter(
      (key) => !KEPT_NOTES.has(key) && key !== 'tabiki:coming-trips',
    ),
  ).toEqual([])
  const coming = await page.evaluate(() =>
    localStorage.getItem('tabiki:coming-trips'),
  )
  expect(coming ?? '[]').toBe('[]')
  expect(notes).toContain('trkip:theme')
})
