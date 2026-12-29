import { expect, test, type Page } from '@playwright/test'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import { instantAt } from '@/shared/clock'
import { saveTiles, serveTiles } from '@test/helpers/map-tiles'
import { changeItem, sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'
import { isMobile } from '@test/helpers/is-mobile'
import { oldAddresses } from '@test/helpers/old-addresses'

const LISBON = 'Europe/Lisbon'
const TRIP = 'portugal-sample'
const TODAY = `/trips/${TRIP}/today`
const PORTO_HOTEL = { lat: 41.1462, lng: -8.6119 }

test.use({
  timezoneId: LISBON,
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile,
})

async function prepare(
  page: Page,
  date: string,
  time: string,
  trip: MappedEntities = sampleTrip(),
): Promise<void> {
  await installSeededDb(page, seedOf(trip))
  await page.clock.setFixedTime(instantAt(date, time, LISBON))
}
const checkIn = (page: Page, trip?: MappedEntities) =>
  prepare(page, '2027-05-14', '13:05', trip)

const box = (page: Page) => page.locator('.today-map__box')
/** The frame of a narrow phone, without its two lines. */
const FRAME_PX = 168
/** The map with its margin, where the scale, the credits and the reasons stand. */
const figure = (page: Page) => page.locator('.today-map')
const drawn = (page: Page) => page.locator('.today-map__canvas--drawn')

/** The app then believes that the phone has no signal, until `signalReturns`. */
async function noSignal(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    })
  })
}
const signalReturns = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { get: () => true })
    window.dispatchEvent(new Event('online'))
  })

const offer = (page: Page) =>
  page.getByRole('button', { name: 'Save the map for use without a signal' })

/** Without a service worker, a new page load empties the caches of WebKit. */
const openToday = (page: Page) =>
  page.getByRole('link', { name: 'Today', exact: true }).tap()

test('the text shows while the map code is still blocked, and nothing jumps', async ({
  page,
}) => {
  await serveTiles(page)
  await checkIn(page)
  let release = () => {}
  const blocked = new Promise<void>((resolve) => (release = resolve))
  await page.route(/maplibre.*\.js/, async (route) => {
    await blocked
    await route.continue()
  })
  await page.goto(TODAY)
  await expect(page.getByText('Next, in 25 min')).toBeVisible()
  await expect(page.getByText('EXAMPLE3', { exact: true })).toBeVisible()
  await expect(box(page)).toBeVisible()
  await expect(drawn(page)).toHaveCount(0)

  const places = () =>
    page
      .locator('.today :is(a, button, h2)')
      .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().top))
  const before = await places()
  release()
  await expect(drawn(page)).toBeVisible({ timeout: 20_000 })
  expect(await places()).toEqual(before)
  expect((await box(page).boundingBox())?.height).toBe(FRAME_PX)
})

/** Moves one finger up. These are the touch events that a phone sends. */
async function swipeUp(page: Page, x: number, y: number): Promise<void> {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', top?: number) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: top === undefined ? [] : [{ x, y: top }],
    })
  await send('touchStart', y)
  for (let moved = 10; moved <= 120; moved += 10) {
    await send('touchMove', y - moved)
  }
  await send('touchEnd')
}

test('a swipe on the map scrolls the page and opens nothing', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can send a swipe.')
  await page.setViewportSize({ width: 360, height: 640 })
  await serveTiles(page)
  await checkIn(page)
  await page.goto(TODAY)
  await expect(drawn(page)).toBeVisible({ timeout: 20_000 })
  const place = await box(page).boundingBox()
  if (!place) throw new Error('The map has no place')

  await swipeUp(page, place.x + place.width / 2, place.y + place.height / 2)
  const scroller = page.locator('.app-shell__content')
  await expect
    .poll(() => scroller.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(60)
  await expect(page).toHaveURL(new RegExp(`${TODAY}$`))
})

test('a tap opens the big map on that stop', async ({ page }) => {
  await serveTiles(page)
  await checkIn(page)
  await page.goto(TODAY)
  await page
    .getByRole('link', {
      name: 'Show Check in at Sample House Porto on the map of the trip',
    })
    .tap()
  await expect(page).toHaveURL(`/trips/${TRIP}?stop=checkin-porto`)
  await expect(
    page.getByRole('dialog').getByText('Check in at Sample House Porto'),
  ).toBeVisible({ timeout: 20_000 })
})

for (const browser of ['this browser', 'Chrome before version 130']) {
  test(`the saved map draws the picture without a signal in ${browser}`, async ({
    page,
  }) => {
    if (browser !== 'this browser') await oldAddresses(page)
    const requests = await serveTiles(page)
    await noSignal(page)
    await checkIn(page)
    await page.goto('/settings')
    await saveTiles(page, TRIP, [PORTO_HOTEL])
    await openToday(page)
    await expect(drawn(page)).toBeVisible({ timeout: 20_000 })
    expect(requests).toEqual([])
  })
}

for (const loss of ['a tile before opening Today', 'the cache on return']) {
  test(`Today notices the loss of ${loss} even when the list stays`, async ({
    page,
  }) => {
    const requests = await serveTiles(page)
    await noSignal(page)
    await checkIn(page)
    await page.goto('/settings')
    await saveTiles(page, TRIP, [PORTO_HOTEL])
    const onReturn = loss === 'the cache on return'
    if (onReturn) {
      await openToday(page)
      await expect(drawn(page)).toBeVisible({ timeout: 20_000 })
    }
    const removed = await page.evaluate(
      async ({ trip, onReturn }) => {
        const name = (await caches.keys()).find((key) =>
          key.startsWith(`tabiki-map-${trip}:`),
        )
        if (!name) throw new Error('The map is missing before the test.')
        if (onReturn) return caches.delete(name)
        const cache = await caches.open(name)
        const [tile] = await cache.keys()
        return cache.delete(tile)
      },
      { trip: TRIP, onReturn },
    )
    expect(removed).toBe(true)
    if (onReturn)
      await page.evaluate(() =>
        document.dispatchEvent(new Event('visibilitychange')),
      )
    else await openToday(page)

    await expect
      .soft(figure(page))
      .toContainText('No signal. Save the map on the Plan page next time.')
    if (onReturn)
      await figure(page).screenshot({
        path: 'pictures/today-after-map-loss.png',
      })
    expect(requests).toEqual([])
    await signalReturns(page)
    await expect(offer(page)).toBeVisible()
    await expect(drawn(page)).toBeVisible({ timeout: 20_000 })
  })
}

test('Issue 681: Today finds a map again when localStorage lost its list', async ({
  page,
}) => {
  const requests = await serveTiles(page)
  await noSignal(page)
  await checkIn(page)
  await page.goto('/settings')
  await saveTiles(page, TRIP, [PORTO_HOTEL])
  const key = `tabiki:saved-map:${TRIP}`
  const list = await page.evaluate((key) => {
    const list = localStorage.getItem(key)
    localStorage.removeItem(key)
    return list
  }, key)
  expect(list).not.toBeNull()

  await openToday(page)

  await expect(drawn(page)).toBeVisible({ timeout: 20_000 })
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(
    list,
  )
  expect(requests).toEqual([])
})

test('the signal goes away while Today checks a missing tile', async ({
  page,
}) => {
  const requests = await serveTiles(page)
  await checkIn(page)
  await page.goto('/settings')
  await saveTiles(page, TRIP, [PORTO_HOTEL])
  await page.evaluate(() => {
    const match = CacheStorage.prototype.match
    CacheStorage.prototype.match = async function (key, options) {
      if (typeof key !== 'string' || !/\/__map\/\d+\/\d+\/\d+$/.test(key))
        return match.call(this, key, options)
      CacheStorage.prototype.match = match
      await new Promise<void>((resume) => {
        document.documentElement.dataset.checkingTile = 'yes'
        window.addEventListener('test:missing-tile', () => resume(), {
          once: true,
        })
      })
      return undefined
    }
  })
  await openToday(page)
  await expect(page.locator('html')).toHaveAttribute(
    'data-checking-tile',
    'yes',
  )
  await expect(page.locator('.today-map__pin')).toBeVisible()
  await expect(offer(page)).toHaveCount(0)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { get: () => false })
    window.dispatchEvent(new Event('offline'))
    window.dispatchEvent(new Event('test:missing-tile'))
  })
  await expect(figure(page)).toContainText(
    'No signal. Save the map on the Plan page next time.',
  )
  expect(requests).toEqual([])
})

test('without a signal and without a saved map the box gives the reason', async ({
  page,
}) => {
  const requests = await serveTiles(page)
  await noSignal(page)
  await checkIn(page)
  await page.goto(TODAY)
  const reason = 'No signal. Save the map on the Plan page next time.'
  await expect(figure(page)).toContainText(reason)
  await expect(page.locator('.today-map__pin')).toBeVisible()
  expect((await box(page).boundingBox())?.height).toBe(FRAME_PX)
  await expect(
    page.getByRole('link', {
      name: `Show Check in at Sample House Porto on the map of the trip. ${reason}`,
    }),
  ).toBeVisible()
  await expect(offer(page)).toHaveCount(0)
  expect(requests).toEqual([])

  await signalReturns(page)
  await expect(drawn(page)).toBeVisible({ timeout: 20_000 })
  await expect(figure(page)).not.toContainText('No signal')
  await expect(offer(page)).toBeVisible()
})

test('a stop outside the saved map has its own reason', async ({ page }) => {
  await serveTiles(page)
  await noSignal(page)
  await checkIn(page)
  await page.goto('/settings')
  await saveTiles(page, TRIP, [{ lat: 38.7101, lng: -9.1375 }])
  await openToday(page)
  await expect(figure(page)).toContainText(
    'No signal. This stop is outside your saved map.',
  )
})

test.describe('The offer to save the map', () => {
  // In WebKit, a request passes the service worker and misses the made-up tiles.
  test.use({ serviceWorkers: 'block' })

  test('one tap opens the panel with the size, and the save ends the offer', async ({
    page,
  }) => {
    test.setTimeout(90_000)
    const checks: string[] = []
    page.on('request', (request) => {
      if (request.method() === 'HEAD') checks.push(request.url())
    })
    await serveTiles(page)
    await checkIn(page)
    await page.goto(TODAY)
    const buttons = page.getByRole('link', { name: 'Open in Maps' })
    const low = (await buttons.boundingBox())!.y
    expect((await offer(page).boundingBox())!.y).toBeGreaterThan(low)

    await offer(page).tap()
    const panel = page.getByRole('dialog', { name: 'Map without a signal' })
    await expect(panel).toContainText(/About \d+ MB/)
    expect(checks).toEqual([])

    await panel.getByRole('button', { name: 'Save map', exact: true }).tap()
    await expect(panel).toContainText('Map saved', { timeout: 60_000 })
    await panel.getByRole('button', { name: 'Close' }).tap()
    await expect(offer(page)).toHaveCount(0)
  })
})

for (const [name, date, count] of [
  ['the day before the trip', '2027-05-09', 1],
  ['two days before the trip', '2027-05-08', 0],
  ['the last day', '2027-05-16', 1],
  ['the day after the trip', '2027-05-17', 0],
] as const) {
  test(`the offer on ${name}: ${count}`, async ({ page }) => {
    await serveTiles(page)
    await prepare(page, date, '08:00')
    await page.goto(TODAY)
    await expect(page.locator('.today__day')).toBeVisible()
    await expect(offer(page)).toHaveCount(count)
  })
}

test('there is no box for a stop without a place', async ({ page }) => {
  await serveTiles(page)
  await checkIn(
    page,
    changeItem(sampleTrip(), 'checkin-porto', { location: undefined }),
  )
  await page.goto(TODAY)
  await expect(page.getByText('EXAMPLE3', { exact: true })).toBeVisible()
  await expect(box(page)).toHaveCount(0)
})

test('a missing tile keeps the box and says so, and a new signal draws it', async ({
  page,
}) => {
  let answer: 'tile' | 'fail' = 'fail'
  await serveTiles(page, () => answer)
  await checkIn(page)
  await page.goto(TODAY)
  await expect(page.getByText('The map did not load.')).toBeVisible({
    timeout: 20_000,
  })
  expect((await box(page).boundingBox())?.height).toBe(FRAME_PX)
  answer = 'tile'
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(drawn(page)).toBeVisible({ timeout: 20_000 })
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`two pins fit during a stop in the ${colorScheme} theme`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme })
    await serveTiles(page)
    await prepare(page, '2027-05-10', '11:25')
    await page.goto(TODAY)
    await expect(drawn(page)).toBeVisible({ timeout: 20_000 })
    await expect(figure(page).getByText('1.0 km apart')).toBeVisible()
    const frame = await box(page).boundingBox()
    for (const label of ['Now', 'Next']) {
      const place = await box(page)
        .getByText(label, { exact: true })
        .boundingBox()
      if (!frame || !place) throw new Error(`${label} has no place`)
      expect(place.x).toBeGreaterThanOrEqual(frame.x)
      expect(place.x + place.width).toBeLessThanOrEqual(frame.x + frame.width)
      expect(place.y).toBeGreaterThanOrEqual(frame.y)
    }
  })
}

test('the train to Porto shows one pin', async ({ page }) => {
  await serveTiles(page)
  await prepare(page, '2027-05-14', '11:00')
  await page.goto(TODAY)
  await expect(page.getByText('Now, until 12:52')).toBeVisible()
  await expect(box(page)).toBeVisible()
  await expect(page.locator('.today-map__pin')).toHaveCount(1)
  await expect(page.locator('.today-map__dot')).toHaveCount(0)
})
