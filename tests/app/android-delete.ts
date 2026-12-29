/**
 * The update step before this one starts with an empty app. Keep it offline for
 * each delete and read the real folders before a restart can clean them.
 */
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

try {
  await startFlightMode()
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
  await run(page, 'deleteOne')
  await picture('one')
  console.log(
    'OK  A cancel keeps both trips. The delete removes only the first.',
  )

  stopApp()
  page = await openApp(phone)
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

  stopApp()
  page = await openApp(phone)
  await run(page, 'afterDelete')
  await picture('empty')
  console.log(
    'OK  No trip, ticket, small picture or map came back after a restart.',
  )
} catch (error) {
  await picture('fault').catch(() => undefined)
  throw error
} finally {
  await phone.close()
  flightMode('disable')
}
