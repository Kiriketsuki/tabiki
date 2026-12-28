/** Issue 476: the bar at the bottom shows all its entries with the first paint. */
import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const LISBON = 'Europe/Lisbon'
const TRIP = '/trips/portugal-sample'

test.use({
  timezoneId: LISBON,
  viewport: { width: 390, height: 844 },
  serviceWorkers: 'block',
})

/** Records each place of the entry "Trips" from the first paint on. */
async function recordPlaces(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const places: number[] = []
    Object.assign(window, { places })
    const look = () => {
      const entry = document.querySelector('nav [aria-label="Trips"]')
      if (entry) places.push(Math.round(entry.getBoundingClientRect().left))
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
}

const placesOf = (page: Page) =>
  page.evaluate(() => [
    ...new Set((window as unknown as { places: number[] }).places),
  ])

test('no entry of the bar moves after a start during a trip', async ({
  page,
}) => {
  await page.route(/^https:/, (route) => route.abort())
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.clock.install({ time: instantAt('2027-05-08', '12:00', LISBON) })
  await page.goto(TRIP)
  const today = page.getByRole('link', { name: 'Today' })
  await expect(page.getByRole('link', { name: 'Trips' })).toBeVisible()
  await page.clock.runFor(1_500)
  await expect(today).toHaveCount(0)

  // The next start is on the first day of the trip.
  await page.clock.setFixedTime(instantAt('2027-05-10', '08:00', LISBON))
  await recordPlaces(page)
  await page.goto(`${TRIP}?sheet=bookings`)
  await expect(today).toBeVisible()
  await page.waitForTimeout(2_000)
  expect(await placesOf(page)).toHaveLength(1)
})
