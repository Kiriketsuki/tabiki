/** Issue 440: a person with a long trip reaches each day and closes it again. */
import { expect, test, type Locator, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { isMobile } from '@test/helpers/is-mobile'
import { longTrip } from '@test/helpers/long-trip'
import { seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const LISBON = 'Europe/Lisbon'

test.use({
  timezoneId: LISBON,
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

async function open(
  page: Page,
  date = '2027-05-01',
  time = '09:05',
): Promise<void> {
  await page.route(/^https:/, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  await installSeededDb(page, seedOf(longTrip()))
  await page.clock.install({ time: instantAt(date, time, LISBON) })
  await page.goto('/trips/portugal-sample')
}

test('a person closes a day of 25 stops from its last stop', async ({
  page,
}) => {
  await open(page)
  const row = page.getByRole('button', { name: /^Day 2\b/ })
  await row.tap()
  const stops = page.locator('.open-day__stops button')
  await expect(stops).toHaveCount(25)
  await stops.last().scrollIntoViewIfNeeded()

  const close = page.getByRole('button', { name: 'Close this day' })
  await expect(close).toBeInViewport({ ratio: 1 })
  await close.tap()
  await expect(stops).toHaveCount(0)
  // The person stays at the day, not at the days below it.
  await expect(row).toBeInViewport({ ratio: 1 })
  await expect(row).toBeFocused()
})

test('a long name takes two lines in the list and all lines in the open day', async ({
  page,
}) => {
  await open(page)
  const name =
    /From the Harbour of Paper Boats to the Upper Town and Home Again/
  const row = page.getByRole('button', { name }).first()
  const lines = await row
    .locator('bdi')
    .first()
    .evaluate(
      (words) =>
        words.clientHeight /
        Number.parseFloat(getComputedStyle(words).lineHeight),
    )
  expect(Math.round(lines)).toBe(2)

  await row.tap()
  const heading = page.getByRole('heading', { level: 2, name })
  const isCut = await heading.evaluate(
    ({ scrollHeight, clientHeight }) => scrollHeight > clientHeight + 4,
  )
  expect(isCut).toBe(false)
})

interface Mark {
  readonly day: number
  readonly order: number
  readonly isNumbered: boolean
  readonly isNext: boolean
}

/** The stops that the map draws. */
function marksOf(page: Page): Promise<Mark[]> {
  return page.evaluate(async () => {
    type Marks = import('maplibre-gl').GeoJSONSource
    const root = document.querySelector('#app') as unknown as {
      __vue_app__?: {
        config: {
          globalProperties: {
            $pinia: { _s: Map<string, { map: import('maplibre-gl').Map }> }
          }
        }
      }
    }
    // A page that still starts has no app and no map.
    const pinia = root.__vue_app__?.config.globalProperties.$pinia
    const map = pinia?._s.get('map-core')?.map
    const marks = map?.getSource<Marks>('itinerary-markers')
    const data = await marks?.getData()
    if (data?.type !== 'FeatureCollection') return []
    return data.features.map(({ properties }) => ({
      day: Number(properties?.dayNumber),
      order: Number(properties?.order),
      isNumbered: properties?.numbered === true,
      isNext: properties?.next === true,
    }))
  })
}

const numbersOf = async (page: Page) =>
  (await marksOf(page)).filter(({ isNumbered }) => isNumbered)

/** Moves the list only. The frame around it must stay. */
function readDay(page: Page, day: number): Promise<void> {
  return page.getByRole('tabpanel').evaluate((list, index) => {
    const entry = list.querySelectorAll('.day-list__entry')[index]
    const way = entry.getBoundingClientRect().top
    list.scrollBy({
      top: way - list.getBoundingClientRect().top,
      behavior: 'instant',
    })
  }, day - 1)
}

const topOf = (part: Locator) =>
  part.evaluate((element) => Math.round(element.getBoundingClientRect().top))

test('the small map numbers the stops that a person reads', async ({
  page,
}) => {
  await open(page)
  await page.getByRole('button', { name: /^Day 2\b/ }).tap()
  const orders = async () => (await numbersOf(page)).map(({ order }) => order)
  await expect.poll(orders).toEqual([1, 2, 3, 4, 5, 6, 7])

  await page.locator('.open-day__stops button').last().scrollIntoViewIfNeeded()
  await expect.poll(orders).toEqual([19, 20, 21, 22, 23, 24, 25])
})

test('the small map shows one day, the next stop and the place of the trip', async ({
  page,
}) => {
  await open(page, '2027-05-11', '13:30')
  const days = async () => [
    ...new Set((await marksOf(page)).map(({ day }) => day)),
  ]
  await expect.poll(days).toEqual([2])
  const next = (await marksOf(page)).filter(({ isNext }) => isNext)
  expect(next).toHaveLength(1)
  expect(next[0].isNumbered).toBe(true)
  const pin = page.locator('.open-day__map').getByTestId('destination-marker')
  await expect(pin.first()).toBeVisible()

  // The wide map keeps the other days as points, so a person can tap them.
  await page.getByRole('button', { name: 'Close this day' }).tap()
  await expect.poll(async () => (await days()).length).toBe(14)
})

test('with all days open the map follows the list, and the page stays', async ({
  page,
}) => {
  await open(page)
  await page.getByRole('button', { name: 'Open all days' }).tap()
  await expect(page.locator('.open-day')).toHaveCount(14)
  const days = async () => [
    ...new Set((await numbersOf(page)).map(({ day }) => day)),
  ]
  for (const day of [3, 4]) {
    const heading = page.locator('.open-day__line').nth(day - 1)
    await readDay(page, day)
    const top = await topOf(heading)
    await expect.poll(days).toEqual([day])
    expect(await topOf(heading)).toBe(top)
  }
  await page.getByRole('button', { name: 'Close all days' }).tap()
  await expect.poll(async () => (await days()).length).toBe(14)
})

test('the keys keep the button for all days in sight as the list grows', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  const start = page.getByRole('button', { name: 'Open all days' })
  const end = page.getByRole('button', { name: 'Close all days' })
  await page.getByTestId('add-day').focus()
  await page.keyboard.press('Tab')
  await expect(start).toBeFocused()
  await expect(start).toBeInViewport({ ratio: 1 })

  await page.keyboard.press('Enter')
  await expect(page.locator('.open-day')).toHaveCount(14)
  await expect(end).toBeFocused()
  await expect(end).toBeInViewport({ ratio: 1 })

  await page.keyboard.press('Space')
  await expect(start).toBeFocused()
  await expect(start).toBeInViewport({ ratio: 1 })
})

test('all days open around the reader, who stays at one place', async ({
  page,
}) => {
  await open(page)
  const all = page.getByRole('button', { name: 'Open all days' })
  await all.scrollIntoViewIfNeeded()
  const list = page.getByRole('tabpanel')
  /** The first day in sight, and its distance from the top of the list. */
  const place = () =>
    list.evaluate((part) => {
      const { top } = part.getBoundingClientRect()
      const days = [...part.querySelectorAll('.day-list__entry')]
      const index = days.findIndex(
        (day) => day.getBoundingClientRect().bottom > top,
      )
      const way = days[index].getBoundingClientRect().top - top
      return { index, way: Math.round(way) }
    })
  const before = await place()
  expect(before.index).toBeGreaterThan(2)
  await all.tap()

  await expect(page.locator('.open-day')).toHaveCount(14)
  await expect(
    page.getByRole('button', { name: 'Close all days' }),
  ).toBeAttached()
  const after = await place()
  expect(after.index).toBe(before.index)
  expect(Math.abs(after.way - before.way)).toBeLessThanOrEqual(2)
})

test('a day that a person closes stays closed while the others open', async ({
  page,
}) => {
  await open(page)
  await page.getByRole('button', { name: 'Open all days' }).tap()
  await page.getByRole('button', { name: 'Close this day' }).first().click()
  await expect(page.locator('.open-day')).toHaveCount(13)
  await page.waitForTimeout(500)
  await expect(page.locator('.open-day')).toHaveCount(13)
})

test('a person who scrolls while the days open keeps the new place', async ({
  page,
}) => {
  await open(page)
  await page.getByRole('button', { name: 'Open all days' }).tap()
  await readDay(page, 8)
  const day = page.locator('.day-list__entry').nth(7)
  const top = await topOf(day)
  await expect(page.locator('.open-day')).toHaveCount(14)
  await page.waitForTimeout(300)
  expect(Math.abs((await topOf(day)) - top)).toBeLessThanOrEqual(2)
})

test('the wide map gets its height back after the next stop', async ({
  page,
}) => {
  const heightOf = async () => {
    const box = await page.locator('[data-map-canvas]').boundingBox()
    const list = await page
      .getByRole('region', { name: 'Plan and bookings' })
      .boundingBox()
    return Math.round((list?.y ?? 0) - (box?.y ?? 0))
  }
  await open(page)
  const usual = await heightOf()

  await page.clock.setSystemTime(instantAt('2027-05-11', '13:30', LISBON))
  await page.reload()
  await page.getByRole('button', { name: 'Open all days' }).tap()
  await expect(page.locator('.open-day')).toHaveCount(14)
  await expect.poll(heightOf).toBe(usual)
})
