/**
 * Issue 234: on a travel day the plan opens on today. These tests hold the
 * behaviour and not the look, so a new design of the page must pass them too.
 */
import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { restingCamera } from '@test/helpers/map-camera'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'
import { isMobile } from '@test/helpers/is-mobile'

const LISBON = 'Europe/Lisbon'
const TRIP = '/trips/portugal-sample'
const DAY_3 = '2027-05-12'
const DAY_4 = '2027-05-13'
const DAY_BEFORE = '2027-05-09'
const SINTRA = { west: -9.7, south: 38.6, east: -8.9, north: 39 }
const LAST_VIEW = { center: [-8.61, 41.14], zoom: 13, bearing: 0, pitch: 0 }

test.use({
  timezoneId: LISBON,
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

async function open(
  page: Page,
  date: string,
  { path = TRIP, seed = seedOf(sampleTrip()), time = '09:05' } = {},
): Promise<void> {
  await page.route(/^https:/, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  await installSeededDb(page, seed)
  await page.clock.install({ time: instantAt(date, time, LISBON) })
  // The person looked at Porto the last time.
  await page.addInitScript(
    (view) =>
      localStorage.setItem(
        'trkip:map:viewport:portugal-sample',
        JSON.stringify(view),
      ),
    LAST_VIEW,
  )
  await page.goto(path)
  await expect(plan(page)).toBeVisible()
}

const plan = (page: Page) =>
  page.getByRole('region', { name: 'Plan', exact: true })
const map = (page: Page) => page.locator('[data-map-canvas]')
/** The open day that shows its way on the map beside its list. */
const shownDay = (page: Page) =>
  plan(page)
    .locator('.day-list__entry')
    .filter({ has: map(page) })

test('the plan opens on today, and the other days stay closed', async ({
  page,
}) => {
  await open(page, DAY_3)

  await expect(plan(page).getByText('Pena Palace')).toBeVisible()
  await expect(plan(page).getByText('Day 3', { exact: true })).toBeInViewport()
  await expect(plan(page).getByText('Belém Tower')).toHaveCount(0)
  await expect(plan(page).getByText('Oceanário de Lisboa')).toHaveCount(0)
})

for (const size of [
  { width: 390, height: 664 },
  { width: 565, height: 1030 },
]) {
  test(`the next stop is in sight at ${size.width} by ${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size)
    await open(page, DAY_4, { time: '13:30' })

    const day = plan(page).locator('.day-list__entry').nth(3)
    const inFull = { ratio: 1 }
    await expect(day.getByText('Day 4', { exact: true })).toBeInViewport(inFull)
    await expect(day.getByText('14:00')).toBeInViewport(inFull)
    await expect(day.getByText('Oceanário de Lisboa')).toBeInViewport(inFull)
    // The strip stays beside the list, so the whole way is in sight too.
    await expect(shownDay(page)).toContainText('Day 4')
    await expect(map(page)).toBeInViewport({ ratio: 0.95 })

    // The stops from before stay above, and the list does not jump back.
    const first = day.getByText('09:00')
    await first.scrollIntoViewIfNeeded()
    await expect(first).toBeInViewport(inFull)
  })
}

test('the plan says "Now" for the stop that Today calls "Now"', async ({
  page,
}) => {
  await open(page, DAY_4, { time: '14:05' })
  const stop = plan(page).getByRole('button', { name: /Oceanário de Lisboa/ })
  await expect(stop.getByText('Now', { exact: true })).toBeVisible()
  await expect(plan(page).getByText('Next', { exact: true })).toHaveCount(0)

  await page.goto(`${TRIP}/today`)
  await expect(page.getByText('Now, since 14:00')).toBeVisible()
})

test('the map opens on the stops of today, also with a slow font', async ({
  page,
}) => {
  await page.route(/\.woff2/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await open(page, DAY_3)

  await expect(shownDay(page)).toContainText('Day 3')
  await expect(map(page)).toBeInViewport()
  const camera = await restingCamera(page)
  expect(camera.lng).toBeGreaterThan(SINTRA.west)
  expect(camera.lng).toBeLessThan(SINTRA.east)
  expect(camera.lat).toBeGreaterThan(SINTRA.south)
  expect(camera.lat).toBeLessThan(SINTRA.north)
})

test('a day without a place shows the whole trip on the map', async ({
  page,
}) => {
  const trip = sampleTrip()
  const today = trip.days.find((day) => day.date === DAY_3)!.id
  const items = trip.items.map((item) =>
    item.day_id === today ? { ...item, location: undefined } : item,
  )
  await open(page, DAY_3, { seed: seedOf({ ...trip, items }) })

  await expect(plan(page).getByText('Pena Palace')).toBeVisible()
  await expect(map(page)).toBeInViewport()
  await expect(shownDay(page)).toHaveCount(0)
})

test('a link to a stop opens that stop', async ({ page }) => {
  await open(page, DAY_3, { path: `${TRIP}?stop=arrive-lisbon` })

  await expect(shownDay(page)).toHaveCount(0)
  await expect(page.getByTestId('pin-bottom-sheet')).toContainText(
    'Arrive in Lisbon',
  )
})

test('one tap opens all days, and one more closes them', async ({ page }) => {
  await open(page, DAY_3)
  await plan(page).getByRole('button', { name: 'Open all days' }).tap()
  await expect(plan(page).getByText('Belém Tower')).toBeVisible()
  await expect(shownDay(page)).toHaveCount(0)
  await expect(plan(page).getByText('Pena Palace')).toBeVisible()

  await plan(page).getByRole('button', { name: 'Close all days' }).tap()
  await expect(plan(page).getByText('Pena Palace')).toHaveCount(0)
})

test('the map follows the day that a person opens and closes', async ({
  page,
}) => {
  await open(page, DAY_BEFORE)
  const view = await restingCamera(page)
  const canvas = page.locator('.maplibregl-canvas')
  await canvas.evaluate((element) => element.setAttribute('data-same', ''))

  await plan(page)
    .getByRole('button', { name: /^Day 3/ })
    .tap()
  await expect(shownDay(page)).toContainText('Day 3')
  const camera = await restingCamera(page)
  expect(camera.lat).toBeGreaterThan(SINTRA.south)
  expect(camera.lat).toBeLessThan(SINTRA.north)

  await plan(page).getByRole('button', { name: 'Close this day' }).tap()
  await expect(shownDay(page)).toHaveCount(0)
  const back = await restingCamera(page)
  expect(back.lat).toBeCloseTo(view.lat, 2)
  expect(back.lng).toBeCloseTo(view.lng, 2)
  // One map moves between the places, so it never loads twice.
  await expect(page.locator('.maplibregl-canvas[data-same]')).toHaveCount(1)
})

test('the day before the trip changes nothing', async ({ page }) => {
  await open(page, DAY_BEFORE)

  await expect(shownDay(page)).toHaveCount(0)
  await expect(plan(page).getByText('Pena Palace')).toHaveCount(0)
  expect((await restingCamera(page)).lat).toBeCloseTo(LAST_VIEW.center[1], 1)
})
