/** Issue 419: a person with larger text on the phone uses each screen. */
import { expect, test, type Page } from '@playwright/test'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import { instantAt } from '@/shared/clock'
import { isMobile } from '@test/helpers/is-mobile'
import { longTrip } from '@test/helpers/long-trip'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const LISBON = 'Europe/Lisbon'

test.use({
  timezoneId: LISBON,
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

/** Makes all text larger, as the setting of the phone does. */
async function setTextSize(page: Page, percent: number): Promise<void> {
  await page.addInitScript((size) => {
    const grow = () => {
      const root = document.documentElement as HTMLElement | null
      root?.style.setProperty('font-size', `${size}%`)
    }
    // Firefox has the root of the page already. The others get it later.
    grow()
    new MutationObserver(grow).observe(document, { childList: true })
  }, percent)
}

async function open(
  page: Page,
  trip: MappedEntities,
  percent: number,
): Promise<void> {
  await setTextSize(page, percent)
  await page.route(/^https:/, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  await installSeededDb(page, seedOf(trip))
  await page.clock.install({ time: instantAt('2027-05-01', '13:30', LISBON) })
  await page.goto('/trips/portugal-sample')
  await expect(page.locator('.day-list')).toBeVisible()
  const size = await page.evaluate(() =>
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
  )
  expect(size).toBeCloseTo((16 * percent) / 100, 1)
}

for (const [name, width, height, percent, trip] of [
  ['text at 200 percent', 390, 664, 200, sampleTrip],
  ['text at 200 percent on a small phone', 320, 568, 200, sampleTrip],
  ['a long name on a small phone', 320, 568, 100, longTrip],
  ['a phone held sideways', 664, 390, 100, sampleTrip],
] as const) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } })

    test('the list of days has room before the trip', async ({ page }) => {
      await open(page, trip(), percent)
      // At 200 percent the name of the trip takes the room of the second day.
      const days = percent === 200 ? 1 : 2
      const dayPx = 3.5 * 16 * (percent / 100)
      await expect
        .poll(() =>
          page.getByRole('tabpanel').evaluate((list) => list.clientHeight),
        )
        .toBeGreaterThanOrEqual(days * dayPx - 1)
      // The way back to the map stays.
      await expect(page.getByRole('slider')).toBeInViewport({ ratio: 1 })
    })

    test('a person reaches each stop of an open day', async ({ page }) => {
      await open(page, trip(), percent)
      await page.getByRole('button', { name: /^Day 2\b/ }).tap()
      const stops = page.locator('.open-day__stops button')
      const line = page.locator('.open-day__when')
      for (const stop of [stops.first(), stops.last()]) {
        await stop.scrollIntoViewIfNeeded()
        // The number and the date of the day stay above the list.
        await expect(line).toBeInViewport({ ratio: 1 })
        await stop.tap()
        const card = page.getByRole('dialog')
        await expect(card).toBeVisible()
        await card.getByRole('button', { name: 'Close' }).tap()
        await expect(card).toHaveCount(0)
      }
    })
  })
}
