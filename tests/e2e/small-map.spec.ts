import { expect, test, type Page } from '@playwright/test'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import { instantAt } from '@/shared/clock'
import { saveTiles, serveTiles } from '@test/helpers/map-tiles'
import { changeItem, sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'
import { isMobile } from '@test/helpers/is-mobile'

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
const drawn = (page: Page) => page.locator('.today-map__canvas--drawn')

/** The app then believes that the phone has no signal. */
async function noSignal(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { get: () => false })
  })
}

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
  expect((await box(page).boundingBox())?.height).toBe(130)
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

test('the saved map draws the picture without a signal', async ({ page }) => {
  const requests = await serveTiles(page)
  await noSignal(page)
  await checkIn(page)
  await page.goto('/settings')
  await saveTiles(page, TRIP, [PORTO_HOTEL])
  await page.goto(TODAY)
  await expect(drawn(page)).toBeVisible({ timeout: 20_000 })
  expect(requests).toEqual([])
})

test('there is no box without a signal and without a saved map', async ({
  page,
}) => {
  await serveTiles(page)
  await noSignal(page)
  await checkIn(page)
  await page.goto(TODAY)
  await expect(page.getByText('EXAMPLE3', { exact: true })).toBeVisible()
  await expect(box(page)).toHaveCount(0)
})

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
  expect((await box(page).boundingBox())?.height).toBe(130)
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
    await expect(box(page).getByText('1.0 km apart')).toBeVisible()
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
