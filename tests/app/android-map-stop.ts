/**
 * Ends the app in the moment after a map was saved, removed or deleted with its trip. A
 * saved map must stay, and no other map may come back:
 * npx tsx tests/app/android-map-stop.ts [rounds]
 */
import { mkdirSync } from 'node:fs'
import type { Page, Route } from '@playwright/test'
import { zipSample } from '../helpers/real-database'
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

const OUT = 'app-check'
const TRIP = 'portugal-sample'
const LIST = `tabiki:saved-map:${TRIP}`
const SAVE_LIMIT = 300_000
const USES_MAP = 'No signal. You see your saved map.'
const HAS_NO_MAP = 'Your stops stay on the map without a signal.'
const rounds = Number(process.argv[2] ?? 1)

mkdirSync(OUT, { recursive: true })
ignoreClosedConnections()
const phone = await connect()

/** The provider of the tiles gets each question only one time. */
const answers = new Map<string, Promise<{ status: number; body: Buffer }>>()
async function answer(route: Route): Promise<void> {
  const url = route.request().url()
  const known =
    answers.get(url) ??
    fetch(url).then(async (response) => ({
      status: response.status,
      body: Buffer.from(await response.arrayBuffer()),
    }))
  answers.set(url, known)
  const { status, body } = await known
  await route.fulfill({
    status,
    headers: {
      'access-control-allow-origin': '*',
      'content-length': String(body.length),
    },
    body: route.request().method() === 'HEAD' ? undefined : body,
  })
}

/**
 * Waits inside the page, because each question from here takes too long. The content rule
 * of the app refuses waitForFunction, but it lets one question answer late.
 */
const until = (page: Page, isTrue: string) =>
  page.evaluate(`new Promise((done, fail) => {
    const end = performance.now() + ${SAVE_LIMIT}
    const timer = setInterval(() => {
      const isThere = ${isTrue}
      if (!isThere && performance.now() < end) return
      clearInterval(timer)
      if (isThere) done(true)
      else fail(new Error('This did not come in time.'))
    }, 10)
  })`)

interface Copies {
  /** The cache that the list in localStorage names. */
  readonly named: string | null
  /** The caches of this trip, with their number of tiles. */
  readonly caches: Readonly<Record<string, number>>
  readonly tiles: number
}
const copies = async (page: Page): Promise<Copies> =>
  JSON.parse(
    await page.evaluate<string>(`(async () => {
    const list = JSON.parse(localStorage.getItem('${LIST}') ?? 'null')
    const found = {}
    for (const name of await caches.keys()) {
      if (!name.startsWith('tabiki-map-${TRIP}:')) continue
      const keys = await (await caches.open(name)).keys()
      found[name] = keys.filter(({ url }) => /\\/\\d+\\/\\d+\\/\\d+$/.test(url)).length
    }
    return JSON.stringify({ named: list?.cache ?? null, caches: found, tiles: list?.tiles.length ?? 0 })
  })()`),
  ) as Copies

const goToTrip = (page: Page) =>
  page.goto(new URL(`/trips/${TRIP}`, page.url()).href)

async function openWithSignal(): Promise<Page> {
  flightMode('disable')
  const page = await openApp(phone)
  await expect.poll(() => page.evaluate('navigator.onLine')).toBe(true)
  await page.route('https://tiles.openfreemap.org/**', answer)
  return page
}

async function importTrip(page: Page): Promise<void> {
  await page.goto(new URL('/import', page.url()).href)
  await page.locator('input[type=file]').setInputFiles({
    name: `${TRIP}.zip`,
    mimeType: 'application/zip',
    buffer: zipSample((_name, text) => text),
  })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.waitForURL(new RegExp(`/trips/${TRIP}`))
}

async function openPanel(page: Page) {
  await page.getByTestId('map-layer-control-pill').click()
  await page
    .getByTestId('map-layer-control')
    .getByRole('button', { name: /^(Save map|Saved map)$/ })
    .click()
  return page.getByRole('dialog', { name: 'Map without a signal' })
}

const IS_SAVED = `[...document.querySelectorAll('dialog h3, [role=dialog] h3')].some((title) => title.textContent.includes('Map saved'))`

async function save(page: Page, isAgain: boolean): Promise<void> {
  const panel = await openPanel(page)
  if (isAgain) await panel.getByRole('button', { name: 'Save again' }).click()
  await panel.getByRole('button', { name: 'Save map', exact: true }).click()
  await until(page, IS_SAVED)
}

/** Opens the trip in flight mode after the end of the app. */
async function openCold(name: string, words: string) {
  await startFlightMode()
  const page = await openApp(phone)
  const before = await copies(page)
  await goToTrip(page)
  await expect(page.getByText(words)).toBeVisible()
  const after = await copies(page)
  await takePicture(phone, `${OUT}/map-stop-${name}.png`)
  console.log(`     ${name}: ${JSON.stringify({ before, after })}`)
  stopApp()
  return { before, after }
}

function expectWhole({ named, caches, tiles }: Copies): void {
  expect(tiles).toBeGreaterThan(0)
  expect(named && caches[named]).toBe(tiles)
}

async function round(number: number): Promise<void> {
  adb('pm', 'clear', APP)
  let page = await openWithSignal()
  await importTrip(page)
  await save(page, false)
  stopApp()
  const first = await openCold(`${number}-first-save`, USES_MAP)
  expectWhole(first.after)
  console.log('OK  The map stays when the app ends just after the first save')

  page = await openWithSignal()
  await goToTrip(page)
  await save(page, true)
  stopApp()
  const again = await openCold(`${number}-second-save`, USES_MAP)
  expectWhole(again.after)
  expect(again.after.named).not.toBe(first.after.named)
  console.log(
    'OK  The new map stays when the app ends just after a second save',
  )

  // The app offers the removal when a phone has no space for the next map.
  page = await openWithSignal()
  await goToTrip(page)
  await page.evaluate(
    `navigator.storage.estimate = () => Promise.resolve({ quota: 1, usage: 1 })`,
  )
  const panel = await openPanel(page)
  await panel.getByRole('button', { name: 'Save again' }).click()
  await panel.getByRole('button', { name: 'Save map', exact: true }).click()
  await panel.getByRole('button', { name: 'Remove saved map' }).click()
  await panel.getByRole('button', { name: 'Remove map', exact: true }).click()
  const isGone = `localStorage.getItem('${LIST}') === null`
  await until(page, isGone)
  stopApp()
  const removed = await openCold(`${number}-removed-map`, HAS_NO_MAP)
  expect(removed.after.caches).toEqual({})
  console.log('OK  A removed map does not come back')

  page = await openWithSignal()
  await goToTrip(page)
  await save(page, false)
  await goToTrip(page)
  await page.locator('.trip-detail__banner--tappable').click()
  await page.getByRole('button', { name: 'Delete trip', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Keep trip' })).toBeVisible()
  await page.getByRole('button', { name: 'Delete trip', exact: true }).click()
  await until(page, isGone)
  stopApp()
  // The same trip can come back from a file, but its old map must not.
  await startFlightMode()
  page = await openApp(phone)
  await importTrip(page)
  stopApp()
  const deleted = await openCold(`${number}-deleted-trip`, HAS_NO_MAP)
  expect(deleted.after.caches).toEqual({})
  console.log('OK  The map of a deleted trip does not come back')
}

try {
  for (let number = 1; number <= rounds; number++) await round(number)
} catch (error) {
  await phone
    .screenshot({ path: `${OUT}/map-stop-fault.png` })
    .catch(() => undefined)
  throw error
} finally {
  flightMode('disable')
  await phone.close().catch(() => undefined)
}
