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
import {
  accountAndBackup,
  countNotes,
  sampleNotes,
  sampleSession,
} from './walk/sample-storage'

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

const count = (page: Page, id: string) => page.evaluate(countNotes, id)

type Close = 'stop' | 'home' | 'later'

/** A web view under inspection can report a visible page even on the home screen. */
async function close(how: Close) {
  if (how !== 'stop') {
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
  }
  if (how === 'later') await wait(10_000)
  stopApp()
}

async function start() {
  adb('pm', 'clear', APP)
  const page = await openApp(phone)
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(
    page.getByRole('button', { name: 'Restore', exact: true }),
  ).toBeEnabled()
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'trips.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await twoTrips()),
  })
  await expect(page.getByText(/restored 2 trips/)).toBeVisible()
  await page.evaluate(sampleNotes)
  await run(page, 'prepareTrips')
  return page
}

const both = async (page: Page) => ({
  original: await count(page, 'portugal-sample'),
  kept: await count(page, 'second'),
})

/** Read the same two maps after a restart without a delete, then remove one. */
async function control() {
  let page = await start()
  await run(page, 'checkBoth')
  const before = await both(page)
  await picture('two-later')
  await close('later')
  page = await openApp(phone)
  await expect(page.locator('[data-trip-id="second"]')).toBeVisible()
  const after = await both(page)
  console.log('Sample control', JSON.stringify({ before, after }))
  await run(page, 'checkBoth')
  await first('later', page, 'control-later')
}

async function first(how: Close, page: Page, label: string) {
  await run(page, 'removeFirstTrip')
  const before = await both(page)
  await picture('one-' + label)
  await close(how)
  page = await openApp(phone)
  await expect(page.locator('[data-trip-id="second"]')).toBeVisible()
  await run(page, 'checkKeptFiles')
  const after = await both(page)
  console.log('Sample ' + label, JSON.stringify({ before, after }))
  await run(page, 'checkSecond')
  expect(after.original.caches).toBe(0)
  expect(after.original.tiles).toBe(0)
  expect(after.original.map).toBe(0)
}

async function last(how: Close) {
  let page = await start()
  await run(page, 'removeFirstTrip')
  await page.evaluate(sampleSession)
  await run(page, 'askToDeleteAll')
  const signOut = page.getByRole('checkbox', {
    name: 'Sign out of sharing too',
  })
  await signOut.check()
  await expect(signOut).toBeChecked()
  expect(await page.evaluate(accountAndBackup)).toEqual([1, 1])
  await wait(10_000)
  expect(folders()).toContain('tickets')
  // A start clears an old camera file too. Place this one after the start.
  adb('su', '0', 'touch', folder + '/' + leftover, folder + '/keep.jpg')
  expect(photos()).toEqual([leftover, 'keep.jpg'])
  await picture('question-' + how)
  const answer = page
    .getByRole('group', { name: 'Delete all trips?' })
    .getByRole('button', { name: 'Delete all trips' })
  await Promise.all([page.waitForEvent('load'), answer.click()])
  await run(page, 'afterDelete')
  expect(await page.evaluate(accountAndBackup)).toEqual([0, 0])
  expect(photos()).toEqual(['keep.jpg'])
  expect(folders()).not.toContain('tickets')
  expect(folders()).not.toContain('tickets-waiting')
  console.log(
    'OK  Delete all trips clears the ticket and camera folders and keeps the other picture.',
  )

  await close(how)
  page = await openApp(phone)
  const lastFiles = await count(page, 'second')
  const names = await page.evaluate(accountAndBackup)
  console.log('Last sample ' + how, JSON.stringify({ lastFiles, names }))
  await picture('empty-' + how)
  await run(page, 'afterDelete')
  expect(names).toEqual([0, 0])
  expect(lastFiles.caches).toBe(0)
  expect(lastFiles.tiles).toBe(0)
  expect(lastFiles.map).toBe(0)
  console.log(
    'OK  No trip, ticket, small picture or map came back after a restart.',
  )
}

try {
  await startFlightMode()
  const failures: unknown[] = []
  const measure = async (name: string, step: () => Promise<void>) => {
    try {
      await step()
    } catch (error) {
      failures.push(error)
      await picture('fault-' + name).catch(() => undefined)
    } finally {
      stopApp()
    }
  }
  await measure('control', control)
  for (const how of ['later', 'home', 'stop'] as const) {
    await measure('one-' + how, async () => first(how, await start(), how))
    await measure('all-' + how, () => last(how))
  }
  if (failures.length) throw new AggregateError(failures, 'Check each restart.')
} finally {
  await phone.close()
  flightMode('disable')
}
