/** Real Android Files. No page receives an input file from Playwright here. */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Locator } from '@playwright/test'
import { closeWithDriver } from './android-driver'
import {
  adb,
  APP,
  connect,
  expect,
  flightMode,
  ignoreClosedConnections,
  openApp,
  START_LIMIT,
  startFlightMode,
  stopApp,
} from './android-phone'
import { cancelDocument, openDocument } from './android-picker'
import { darkPoints, DARK_POINTS } from './android-picture'
import { takePicture } from './android-windows'
import { checkImport, pickerFiles } from './picker/files'

ignoreClosedConnections()
const phone = await connect()
const files = pickerFiles()
const folder = 'TabikiFiles'
const path = '/sdcard/Download/' + folder
const documents = { pkg: /.*documentsui/ }
const limit = { timeout: START_LIMIT }
const picture = (name: string) =>
  takePicture(phone, 'app-check/pick-' + name + '.png')

let stage = 'prepare the samples'
let failed = false

async function show(button: Locator) {
  await button.click()
  await phone.wait(documents, limit)
}

async function cancel(button: Locator, name: keyof typeof files) {
  stage = 'cancel ' + name
  await show(button)
  await cancelDocument(phone)
  await expect(button).toBeEnabled()
}

async function pick(button: Locator, name: keyof typeof files) {
  stage = 'choose ' + name
  await show(button)
  await openDocument(phone, folder, name, () => picture(name))
  stage = 'check ' + name
  console.log('OK  Android returned from Files with ' + name)
}

function checkDisk() {
  stopApp()
  const data = '/data/data/' + APP
  const read = (file: string) =>
    execFileSync('adb', ['exec-out', 'su', '0', 'cat', data + file], {
      maxBuffer: 20_000_000,
    })
  const copy = join(mkdtempSync(join(tmpdir(), 'tabiki-picker-')), 'trip.db')
  writeFileSync(copy, read('/databases/tabiki.db'))
  const db = new DatabaseSync(copy, { readOnly: true })
  try {
    checkImport(db, (file) => read('/files/tickets/' + file))
  } finally {
    db.close()
  }
}

try {
  adb('pm', 'clear', APP)
  adb('mkdir', '-p', path)
  for (const [name, bytes] of Object.entries(files)) {
    await phone.push(bytes, path + '/' + name)
  }
  adb(
    'content call --method scan_volume --uri content://media --arg external_primary',
  )

  await startFlightMode()
  stage = 'open the import page'
  let page = await openApp(phone)
  await page.getByRole('button', { name: 'New trip or import' }).click()
  await page.getByRole('button', { name: 'Import a trip' }).click()
  const choose = page.getByRole('button', { name: 'Choose a file' })
  const preview = page.getByRole('heading', { name: 'Portugal Sample' })
  const confirm = page.getByRole('button', { name: 'Import', exact: true })
  await cancel(choose, 'trip.trkip')
  await expect(preview).toHaveCount(0)
  await pick(choose, 'trip.trkip')
  await expect(preview).toBeVisible()
  await expect(confirm).toBeEnabled()
  await page
    .locator('.import-flow__actions')
    .getByRole('button', { name: 'Back' })
    .click()
  await cancel(choose, 'week.zip')
  await expect(preview).toHaveCount(0)
  await pick(choose, 'week.zip')
  await expect(preview).toBeVisible()
  await confirm.click()
  await page.waitForURL(/\/trips\/portugal-sample/)
  await page.getByRole('tab', { name: 'Bookings' }).click()
  await page.getByRole('button', { name: /Flight to Lisbon/ }).click()
  await page.waitForURL(/\/bookings\/sample-flight-out/)
  const booking = page.url()
  const add = page.getByRole('button', { name: 'Add a file' })
  const open = page.getByRole('button', { name: 'Open ticket.pdf' })
  await cancel(add, 'ticket.pdf')
  await expect(open).toHaveCount(0)
  await pick(add, 'ticket.pdf')
  await expect(open).toBeVisible()
  await expect(page.getByText('Ready for offline use.')).toBeVisible()

  stage = 'open the ticket after a restart'
  stopApp()
  page = await openApp(phone)
  await expect(page.locator('[data-trip-id="portugal-sample"]')).toBeVisible()
  await page.goto(booking)
  await page.getByRole('button', { name: 'Open ticket.pdf' }).click()
  await expect.poll(() => darkPoints(page), limit).toBeGreaterThan(DARK_POINTS)
  await picture('offline')
  stage = 'check the trip and the ticket on disk'
  checkDisk()
  console.log(
    'OK  One trip, seven days, 40 stops and the whole ticket after a restart offline.',
  )
} catch (error) {
  failed = true
  console.error('Android file check failed at ' + stage)
  await phone
    .screenshot({ path: 'app-check/pick-fault.png' })
    .catch(() => undefined)
  throw error
} finally {
  try {
    try {
      flightMode('disable')
    } finally {
      await closeWithDriver(phone)
    }
  } catch (error) {
    if (!failed) throw error
    console.error('The Android connection also failed to close.')
  }
}
