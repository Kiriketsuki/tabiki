/** Issue 440: a person with a long trip reaches each day and closes it again. */
import { expect, test, type Page } from '@playwright/test'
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

async function open(page: Page): Promise<void> {
  await page.route(/^https:/, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  await installSeededDb(page, seedOf(longTrip()))
  await page.clock.install({ time: instantAt('2027-05-01', '09:05', LISBON) })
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
