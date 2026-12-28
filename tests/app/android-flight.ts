/**
 * Uses the build from Android App on a virtual phone. Saves a map and opens the trip
 * without a signal after a complete stop of the app and after a restart of the phone.
 * npx tsx tests/app/android-flight.ts
 */
import { mkdirSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import type { Page } from '@playwright/test'
import { zipSample } from '../helpers/real-database'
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
} from './android-phone'
import {
  coloursOfTheMap,
  DARK_POINTS,
  darkPoints,
  type MapColours,
} from './android-picture'
import { answerOf, becomeRoot } from './android-root'
import { signalAtStart } from './android-signal'
import { LARGEST } from './map-streets'

const OUT = 'app-check'
const STOPS = 40
const BOOKING = '/trips/portugal-sample/bookings/sample-flight-out'
/** A ticket with Japanese letters needs an extra file of the app. */
const TICKET = 'UniJIS-UTF16-H.pdf'
const SAVE_LIMIT = 300_000
const RESTART_LIMIT = 420_000
/** The map loads its pieces first, and the numbers of the day come last. */
const MAP_MS = 20_000
/** A saved map had more than 500 colours, and pins on an empty paper had fewer than 200. */
const COLOURS = 250

mkdirSync(OUT, { recursive: true })
ignoreClosedConnections()
let phone = await connect()

async function lookAtTheMap(page: Page, name: string): Promise<MapColours> {
  await page.waitForTimeout(MAP_MS)
  const picture = await phone.screenshot({ path: `${OUT}/${name}.png` })
  const map = await coloursOfTheMap(page, picture)
  console.log(
    `${name}: ${map.colours} colours, the largest has ${(map.largest * 100).toFixed(1)} %`,
  )
  return map
}

function expectStreets(map: MapColours): void {
  expect(map.colours).toBeGreaterThan(COLOURS)
  expect(map.largest).toBeLessThan(LARGEST)
}

const openTrip = async (page: Page) => {
  await page
    .locator('.field-journal')
    .getByRole('button', { name: 'Portugal Sample' })
    .click()
  await page.waitForURL(/\/trips\//)
}

async function lookAtTheTrip(page: Page, when: string): Promise<void> {
  await openTrip(page)
  const warning = page.getByText('No signal. You see your saved map.')
  await expect(warning).toBeVisible()
  const whole = await lookAtTheMap(page, `${when}-whole-trip`)
  await page.getByRole('button', { name: /Day 4/ }).first().click()
  const day = await lookAtTheMap(page, `${when}-day-4`)
  console.log(
    `The page believes that it has a signal ${when}: ${String(await page.evaluate('navigator.onLine'))}`,
  )
  // An open day has no such button, so the page starts again with all days closed.
  await page.goto(page.url())
  await page.getByRole('button', { name: 'Open all days' }).click()
  await expect(page.locator('[data-item-id]')).toHaveCount(STOPS)
  await expect(warning).toBeVisible()
  expectStreets(whole)
  expectStreets(day)
  await page.goto(new URL(BOOKING, page.url()).href)
  await page.getByRole('button', { name: `Open ${TICKET}` }).click()
  await expect
    .poll(() => darkPoints(page), { timeout: START_LIMIT })
    .toBeGreaterThan(DARK_POINTS)
  await phone.screenshot({ path: `${OUT}/${when}-ticket.png` })
  console.log(`OK  The trip, its saved map and its ticket open ${when}`)
}

try {
  // Without a signal, the new app has no piece of a map.
  await startFlightMode()
  adb('pm', 'clear', APP)
  let page = await openApp(phone)
  await page.getByRole('button', { name: 'New trip or import' }).click()
  await page.getByRole('button', { name: 'Import a trip' }).click()
  await page.waitForURL(/\/import/)
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample((_name, text) => text),
  })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.waitForURL(/\/trips\/portugal-sample/)
  await expect(
    page.getByText('Your stops stay on the map without a signal.'),
  ).toBeVisible()
  const empty = await lookAtTheMap(page, 'before-the-map-is-saved')
  expect(empty.largest).toBeGreaterThan(LARGEST)
  console.log('OK  The check of the map refuses pins on an empty paper')
  flightMode('disable')
  await expect.poll(() => page.evaluate('navigator.onLine')).toBe(true)
  await page.goto(new URL(BOOKING, page.url()).href)
  await page
    .locator('input[accept*=".pdf"]')
    .setInputFiles(`tests/fixtures/${TICKET}`)
  await expect(page.getByText('Ready for offline use.')).toBeVisible()
  await page.getByRole('link', { name: 'Trips' }).click()
  await openTrip(page)
  await page.getByTestId('map-layer-control-pill').click()
  await page
    .getByTestId('map-layer-control')
    .getByRole('button', { name: 'Save map' })
    .click()
  const panel = page.getByRole('dialog', { name: 'Map without a signal' })
  await panel.getByRole('button', { name: 'Save map', exact: true }).click()
  await expect(panel).toContainText('Map saved', { timeout: SAVE_LIMIT })
  await page.waitForTimeout(5000)
  await phone.screenshot({ path: `${OUT}/map-is-saved.png` })
  console.log(
    `The window says: ${(await panel.innerText()).replace(/\n+/g, ' | ')}`,
  )
  await expect(panel).toContainText('Ready for flight mode')
  console.log('OK  The map is saved, and the trip is ready for flight mode')

  page = await signalAtStart(phone)
  await lookAtTheTrip(page, 'after-a-stop')

  await phone.close()
  const boot = answerOf('cat', '/proc/sys/kernel/random/boot_id')
  // The phone writes the state of the flight mode to its disk after some seconds.
  await wait(15_000)
  // The command loses its connection when the phone goes down.
  answerOf('reboot')
  const end = Date.now() + RESTART_LIMIT
  const isReady = () =>
    ![boot, ''].includes(answerOf('cat', '/proc/sys/kernel/random/boot_id')) &&
    answerOf('getprop', 'sys.boot_completed') === '1'
  while (!isReady()) {
    if (Date.now() > end) throw new Error('The phone did not start again.')
    await wait(1000)
  }
  await becomeRoot()
  expect(adb('settings', 'get', 'global', 'airplane_mode_on').trim()).toBe('1')
  phone = await connect()
  page = await openApp(phone)
  await lookAtTheTrip(page, 'after-a-restart')
} catch (error) {
  await phone
    .screenshot({ path: `${OUT}/flight-fault.png` })
    .catch(() => undefined)
  throw error
} finally {
  await phone.close().catch(() => undefined)
}
