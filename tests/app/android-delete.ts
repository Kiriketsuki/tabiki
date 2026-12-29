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
import { bundlePage } from './database/bundle'
import { twoTrips } from './walk/backup'

const script = await bundlePage('tests/app/walk/delete.ts')
const run = (page: Page, step: keyof typeof import('./walk/delete')) =>
  page.evaluate(`${script}\n;databaseTest.${step}()`)

ignoreClosedConnections()
const phone = await connect()
const picture = (name: string) =>
  phone.screenshot({ path: 'app-check/delete-' + name + '.png' })
const folder = `/sdcard/Android/data/${APP}/files/Pictures`
const photos = () =>
  adb('su', '0', 'ls', '-1', folder).trim().split(/\r?\n/).sort()
const leftover = 'JPEG_20270101_120000_123.jpg'
const files = `/data/data/${APP}/files`
const folders = () => adb('su', '0', 'ls', '-1', files).trim().split(/\r?\n/)

const store = async (page: Page) => {
  await expect(page.getByText(/restored 2 trips/)).toBeVisible()
  await page.evaluate(() => {
    if (navigator.onLine) throw new Error('The samples need flight mode.')
    for (const id of ['portugal-sample', 'second']) {
      localStorage.setItem('tabiki:walks:' + id, '[]')
      localStorage.setItem('tabiki:seen-plan:' + id, '[]')
      localStorage.setItem(
        'trkip:map:viewport:' + id,
        JSON.stringify({ center: [-9, 39], zoom: 8, pitch: 0, bearing: 0 }),
      )
    }
  })
}

/** Count the sample files independently. A read must never open a missing cache. */
async function count(page: Page, id: string) {
  return page.evaluate(async (id) => {
    const maps = (await caches.keys()).filter((name) =>
      name.startsWith('tabiki-map-' + id + ':'),
    )
    let tiles = 0
    for (const name of maps) {
      if (!(await caches.has(name))) continue
      const cache = await caches.open(name)
      for (const key of await cache.keys()) {
        if ((await cache.match(key))?.ok) tiles++
      }
    }
    return {
      caches: maps.length,
      tiles,
      map: Number(localStorage.getItem('tabiki:saved-map:' + id) !== null),
      walks: Number(localStorage.getItem('tabiki:walks:' + id) !== null),
      view: Number(localStorage.getItem('trkip:map:viewport:' + id) !== null),
      plan: Number(localStorage.getItem('tabiki:seen-plan:' + id) !== null),
      coming: Number(
        (localStorage.getItem('tabiki:coming-trips') ?? '').includes(
          '"' + id + '"',
        ),
      ),
    }
  }, id)
}

async function home(page: Page) {
  adb('input', 'keyevent', 'KEYCODE_HOME')
  await expect.poll(() => page.evaluate(() => document.hidden)).toBe(true)
}

async function close(page: Page, how: 'stop' | 'home' | 'later') {
  if (how !== 'stop') await home(page)
  if (how === 'later') await wait(10_000)
  stopApp()
}

async function first(how: 'stop' | 'home' | 'later') {
  adb('pm', 'clear', APP)
  let page = await openApp(phone)
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(
    page.getByRole('button', { name: 'Restore', exact: true }),
  ).toBeEnabled()
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'trips.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await twoTrips()),
  })
  await store(page)
  await run(page, 'deleteOne')
  const before = await count(page, 'portugal-sample')
  await picture('one-' + how)
  await close(page, how)
  page = await openApp(phone)
  await expect(page.locator('[data-trip-id="second"]')).toBeVisible()
  const after = await count(page, 'portugal-sample')
  const kept = await count(page, 'second')
  console.log('Sample ' + how, JSON.stringify({ before, after, kept }))
  return { page, after }
}

try {
  await startFlightMode()
  const samples = []
  for (const how of ['stop', 'home'] as const) {
    const sample = await first(how)
    samples.push(sample.after)
    stopApp()
  }
  const last = await first('later')
  let page = last.page
  samples.push(last.after)
  console.log(
    'OK  A cancel keeps both trips. The delete removes only the first.',
  )
  await page.evaluate(() => {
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
  })
  await run(page, 'askToDeleteAll')
  const signOut = page.getByRole('checkbox', {
    name: 'Sign out of sharing too',
  })
  await signOut.check()
  await expect(signOut).toBeChecked()
  await wait(10_000)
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

  await close(page, 'later')
  page = await openApp(phone)
  await run(page, 'afterDelete')
  const lastFiles = await count(page, 'second')
  const names = await page.evaluate(() =>
    ['tabiki.lastBackupTrips', 'tabiki:planner-session'].map((name) =>
      Number(localStorage.getItem(name) !== null),
    ),
  )
  console.log('Last sample', JSON.stringify({ lastFiles, names }))
  expect(names).toEqual([0, 0])
  await picture('empty')
  console.log(
    'OK  No trip, ticket, small picture or map came back after a restart.',
  )
  for (const result of [...samples, lastFiles]) {
    expect(result.caches).toBe(0)
    expect(result.tiles).toBe(0)
    expect(result.map).toBe(0)
  }
} catch (error) {
  await picture('fault').catch(() => undefined)
  throw error
} finally {
  await phone.close()
  flightMode('disable')
}
