/**
 * The update step before this one starts with an empty app. Keep it offline for
 * each delete and read the real folders before a restart can clean them.
 */
import { setTimeout as wait } from 'node:timers/promises'
import type { Page } from '@playwright/test'
import {
  adb,
  APP,
  connect,
  expect,
  flightMode,
  ignoreClosedConnections,
  openApp,
  startFlightMode,
  stopApp,
} from './android-phone'
import { takePicture } from './android-windows'
import { bundlePage } from './database/bundle'
import { twoTrips } from './walk/backup'

const script = await bundlePage('tests/app/walk/delete.ts')
const run = (page: Page, step: keyof typeof import('./walk/delete')) =>
  page.evaluate(`${script}\n;databaseTest.${step}()`)

ignoreClosedConnections()
const phone = await connect()
const picture = (name: string) =>
  takePicture(phone, 'app-check/delete-' + name + '.png')
const folder = `/sdcard/Android/data/${APP}/files/Pictures`
const photos = () =>
  adb('su', '0', 'ls', '-1', folder).trim().split(/\r?\n/).sort()
const leftover = 'JPEG_20270101_120000_123.jpg'
const files = `/data/data/${APP}/files`
const folders = () => adb('su', '0', 'ls', '-1', files).trim().split(/\r?\n/)

/** Check a normal close after Home. An inspected page can still report visible. */
async function restart() {
  adb('input', 'keyevent', 'KEYCODE_HOME')
  await expect
    .poll(
      () =>
        adb('dumpsys', 'activity', 'activities')
          .split('\n')
          .some((line) =>
            /ResumedActivity.*[\w.]*launcher[\w.]*\//i.test(line),
          ),
      { timeout: 15_000 },
    )
    .toBe(true)
  // Give the web view time to write the pending notes before the complete stop.
  await wait(10_000)
  stopApp()
  return openApp(phone)
}

/** Read only existing cache IDs. Opening a cache by name can create an empty one. */
async function countTiles(page: Page) {
  const session = await page.context().newCDPSession(page)
  try {
    const { caches } = await session.send('CacheStorage.requestCacheNames', {
      securityOrigin: new URL(page.url()).origin,
    })
    for (const { cacheId, cacheName } of caches) {
      const trip = /^tabiki-map-(portugal-sample|second):/.exec(cacheName)?.[1]
      if (!trip) continue
      const { returnCount } = await session.send(
        'CacheStorage.requestEntries',
        {
          cacheId,
          pageSize: 1,
        },
      )
      console.log('Cache entries for ' + trip + ':', returnCount)
    }
  } finally {
    await session.detach()
  }
}

let page: Page | undefined
try {
  await startFlightMode()
  page = await openApp(phone)
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(
    page.getByRole('button', { name: 'Restore', exact: true }),
  ).toBeEnabled()
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'trips.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from((await twoTrips()).original),
  })
  await expect(page.getByText(/restored 2 trips/)).toBeVisible()
  await run(page, 'prepareTrips')
  await picture('both')
  page = await restart()
  await run(page, 'checkBoth')
  console.log('OK  Both tickets and map tiles survived the restart.')

  await run(page, 'removeFirstTrip')
  await picture('one')
  console.log(
    'OK  A cancel keeps both trips. The delete removes only the first.',
  )

  page = await restart()
  await run(page, 'askToDeleteAll')
  expect(folders()).toContain('tickets')
  // A start clears an old camera file too. Place this one after the start.
  adb('su', '0', 'touch', folder + '/' + leftover, folder + '/keep.jpg')
  expect(photos()).toEqual([leftover, 'keep.jpg'])
  await picture('question')
  const answer = page
    .getByRole('group', { name: 'Delete all trips?' })
    .getByRole('button', { name: 'Delete all trips' })
  await Promise.all([page.waitForEvent('load'), answer.click()])
  await run(page, 'afterDelete')
  expect(photos()).toEqual(['keep.jpg'])
  expect(folders()).not.toContain('tickets')
  expect(folders()).not.toContain('tickets-waiting')
  console.log(
    'OK  Delete all trips clears the ticket and camera folders and keeps the other picture.',
  )

  page = await restart()
  await run(page, 'afterDelete')
  await picture('empty')
  console.log(
    'OK  No trip, ticket, small picture or map came back after a restart.',
  )
} catch (error) {
  await phone
    .screenshot({ path: 'app-check/delete-fault.png' })
    .catch(() => undefined)
  if (page && error instanceof Error && error.message.includes('tile'))
    await countTiles(page).catch(() => console.log('No cache count available.'))
  throw error
} finally {
  await phone.close()
  flightMode('disable')
}
