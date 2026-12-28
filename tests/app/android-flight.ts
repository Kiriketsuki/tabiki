/**
 * Saves the map of a trip on a virtual Android phone and opens the trip without a signal,
 * after a complete stop of the app and after a restart of the phone:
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
  ignoreClosedConnections,
  openApp,
  stopApp,
} from './android-phone'
import { answerOf, becomeRoot } from './android-root'

const OUT = 'app-check'
const STOPS = 40
const BOOKING = '/trips/portugal-sample/bookings/sample-flight-out'
/** A ticket with Japanese letters needs an extra file of the app. */
const TICKET = 'UniJIS-UTF16-H.pdf'
const SAVE_LIMIT = 300_000
const RESTART_LIMIT = 420_000
/** The map loads its pieces first, and the numbers of the day come last. */
const MAP_MS = 20_000
/** An empty map has its paper and no road. A map of Lisbon has some hundred colours. */
const COLOURS = 60

const flightMode = (state: 'enable' | 'disable') =>
  adb('cmd', 'connectivity', 'airplane-mode', state)

mkdirSync(OUT, { recursive: true })
ignoreClosedConnections()
let phone = await connect()

/** Counts the colours of the map in the picture of the phone. */
async function coloursOfTheMap(page: Page, name: string): Promise<number> {
  await page.waitForTimeout(MAP_MS)
  const path = `${OUT}/${name}.png`
  const png = (await phone.screenshot({ path })).toString('base64')
  return page.evaluate(`(async () => {
    const box = document.querySelector('[data-map-canvas] canvas').getBoundingClientRect()
    const bytes = Uint8Array.from(atob('${png}'), (sign) => sign.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes]))
    const scale = image.width / innerWidth
    const top = image.height - innerHeight * scale
    const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')
    pen.drawImage(image, 0, 0)
    const { data } = pen.getImageData(
      box.x * scale, box.y * scale, box.width * scale, box.height * scale)
    const colours = new Set()
    for (let at = 0; at < data.length; at += 4)
      colours.add((data[at] >> 3) << 10 | (data[at + 1] >> 3) << 5 | data[at + 2] >> 3)
    console.log('MAP', JSON.stringify(box), scale, top, colours.size)
    return colours.size
  })()`)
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
  const whole = await coloursOfTheMap(page, `${when}-whole-trip`)
  await page.getByRole('button', { name: /Day 4/ }).first().click()
  const day = await coloursOfTheMap(page, `${when}-day-4`)
  console.log(`Colours of the map ${when}: ${whole} and ${day}`)
  console.log(
    `The page believes that it has a signal ${when}: ${String(await page.evaluate('navigator.onLine'))}`,
  )
  // An open day has no such button, so the page starts again with all days closed.
  await page.goto(page.url())
  await page.getByRole('button', { name: 'Open all days' }).click()
  await expect(page.locator('[data-item-id]')).toHaveCount(STOPS)
  await expect(
    page.getByText('No signal. You see your saved map.'),
  ).toBeVisible()
  expect(whole).toBeGreaterThan(COLOURS)
  expect(day).toBeGreaterThan(COLOURS)
  await page.goto(new URL(BOOKING, page.url()).href)
  await page.getByRole('button', { name: `Open ${TICKET}` }).click()
  await expect(page.getByRole('dialog').locator('canvas')).toBeVisible()
  await page.waitForTimeout(5000)
  await phone.screenshot({ path: `${OUT}/${when}-ticket.png` })
  console.log(`OK  The trip, its saved map and its ticket open ${when}`)
}

try {
  flightMode('disable')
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

  stopApp()
  flightMode('enable')
  page = await openApp(phone)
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
