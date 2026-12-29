/** Issue 440: the bookings, the whole trip and the budget of a long trip. */
import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { isMobile } from '@test/helpers/is-mobile'
import { longTrip } from '@test/helpers/long-trip'
import { seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const LISBON = 'Europe/Lisbon'
const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 664 },
  { width: 565, height: 1030 },
]

test.use({
  timezoneId: LISBON,
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

async function open(page: Page, date: string, tab: string): Promise<void> {
  await page.route(/^https:/, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  const seed = seedOf(longTrip())
  await installSeededDb(page, {
    ...seed,
    budget_plans: [
      {
        id: 'plan',
        trip_id: seed.trips?.[0].id,
        home_currency: 'EUR',
        total_amount: 2500,
        created_at: '2027-01-01T00:00:00.000Z',
        updated_at: '2027-01-01T00:00:00.000Z',
      },
    ],
    budget_categories: ['flights', 'hotels', 'food'].map((category) => ({
      id: `plan-${category}`,
      plan_id: 'plan',
      category,
      allocated_amount: 500,
      currency: 'EUR',
    })),
  })
  await page.clock.install({ time: instantAt(date, '09:05', LISBON) })
  await page.goto('/trips/portugal-sample')
  await page.getByRole('tab', { name: tab }).tap()
}

const picture = (page: Page, name: string) =>
  page.screenshot({ path: `pictures/long-${name}.png` })

for (const viewport of SIZES) {
  test.describe(`at ${viewport.width}`, () => {
    test.use({ viewport })

    test('one line at the top leads to the next booking', async ({
      page,
      browserName,
    }) => {
      await open(page, '2027-05-17', 'bookings')
      const line = page.getByRole('button', { name: /^Next: / })
      await expect(line).toBeInViewport({ ratio: 1 })
      await expect(line).toContainText('Mon 17 May, 14:00')
      const box = await line.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(44)
      expect(box?.height).toBeLessThan(60)
      await picture(page, `${browserName}-${viewport.width}-bookings`)

      await line.tap()
      await expect(page).toHaveURL(/\/bookings\/long-booking-\d+/)
    })

    test('the last day of the whole trip ends above the choice', async ({
      page,
      browserName,
    }) => {
      await open(page, '2027-05-01', 'plan')
      const views = page.getByRole('group', { name: 'Show the plan' })
      await views.getByRole('button', { name: 'Whole trip' }).tap()
      // The sheet slides to its new height, so the test waits until it stands.
      await page
        .locator('.trip-detail__sheet')
        .evaluate((sheet) =>
          Promise.all(
            sheet
              .getAnimations({ subtree: true })
              .map((slide) => slide.finished.catch(() => undefined)),
          ),
        )
      const last = page.locator('.plan-trip-overview__day').last()
      await last.evaluate((day) =>
        day.scrollIntoView({ block: 'end', behavior: 'instant' }),
      )
      await picture(page, `${browserName}-${viewport.width}-whole-trip`)
      await expect(last).toBeInViewport({ ratio: 1 })
      const day = await last.boundingBox()
      const bar = await page.locator('.plan-tab__scrubber').boundingBox()
      expect((day?.y ?? 0) + (day?.height ?? 0)).toBeLessThanOrEqual(
        (bar?.y ?? 0) + 1,
      )
      // A list that covers the map starts below the title and its handle.
      const covered = page.locator('.trip-map-surface__frame--covered')
      await expect(covered).toHaveCount(viewport.width === 320 ? 1 : 0)
      if (viewport.width > 320) return
      const title = await page.locator('.trip-detail__banner').boundingBox()
      const tabs = await page
        .getByRole('tablist', { name: 'Parts of the trip' })
        .boundingBox()
      const band = (tabs?.y ?? 0) - (title?.y ?? 0) - (title?.height ?? 0)
      expect(band).toBeLessThanOrEqual(60)
    })

    test('no sum of the budget stands alone at the right', async ({
      page,
      browserName,
    }) => {
      await open(page, '2027-05-01', 'budget')
      const parts = page.locator('.budget-first > div')
      await expect(parts).toHaveCount(2)
      await picture(page, `${browserName}-${viewport.width}-budget`)
      const [spent, left] = await Promise.all([
        parts.first().boundingBox(),
        parts.last().boundingBox(),
      ])
      if (viewport.width >= 390) expect(left?.y).toBe(spent?.y)
      // A sum on its own line starts at the margin, below the first one.
      else if (left?.y !== spent?.y) expect(left?.x).toBe(spent?.x)
    })
  })
}

test('a next booking in sight needs no line, and a past trip has none', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await open(page, '2027-05-01', 'bookings')
  await expect(page.locator('[data-booking-id]').first()).toBeInViewport()
  await expect(page.getByRole('button', { name: /^Next: / })).toHaveCount(0)

  await page.clock.setFixedTime(instantAt('2027-06-01', '09:05', LISBON))
  await page.reload()
  await page.getByRole('tab', { name: 'bookings' }).tap()
  await expect(page.locator('[data-booking-id]').first()).toBeInViewport()
  await expect(page.getByRole('button', { name: /^Next: / })).toHaveCount(0)
})
