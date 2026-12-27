/**
 * Issue 331: a traveller opens a stop and reads the time, the place and the
 * booking code in one look on a small phone.
 */
import { expect, test } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { isMobile } from '@test/helpers/is-mobile'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const LISBON = 'Europe/Lisbon'

test.use({
  timezoneId: LISBON,
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

test.beforeEach(async ({ page }) => {
  await page.route(/^https:/, (route) => route.abort())
  const trip = sampleTrip()
  const items = trip.items.map((item) =>
    item.id === 'arrive-lisbon' ? { ...item, notes: 'Take the metro' } : item,
  )
  await installSeededDb(page, seedOf({ ...trip, items }))
  await page.clock.install({ time: instantAt('2027-05-10', '08:00', LISBON) })
  await page.goto('/trips/portugal-sample')
  await page.locator('[data-item-id="arrive-lisbon"]').tap()
})

test('a stop shows its time, its place and its code in one look', async ({
  page,
}) => {
  const stop = page.getByRole('dialog', { name: 'Arrive in Lisbon on EX101' })
  const maps = stop.getByRole('link', { name: 'Open in Maps' })
  for (const part of [
    stop.getByRole('heading', { name: 'Arrive in Lisbon on EX101' }),
    stop.getByText('09:10', { exact: true }),
    stop.getByText('Lisbon Airport'),
    maps,
    stop.getByText('EXAMPLE1', { exact: true }),
  ]) {
    await expect(part).toBeInViewport({ ratio: 1 })
    // The window lies in front of the page, so a finger in the middle hits it.
    await expect
      .poll(() =>
        part.evaluate((element) => {
          const { x, y, width, height } = element.getBoundingClientRect()
          const hit = document.elementFromPoint(x + width / 2, y + height / 2)
          return element === hit || element.contains(hit)
        }),
      )
      .toBe(true)
  }
  await expect(maps).toHaveAttribute('href', /38\.77/)
  await expect(stop.locator('.paper-note')).toHaveText('Take the metro')
})

test('the other bookings wait behind their heading', async ({ page }) => {
  const stop = page.getByRole('dialog')
  const add = stop.getByRole('button', { name: 'Add', exact: true })
  await expect(stop.getByText('Other bookings')).toBeVisible()
  await expect(add).toHaveCount(0)
  await stop.getByText('Other bookings').tap()
  await expect(add).toHaveCount(2)
  await stop.getByText('Other bookings').tap()
  await expect(add).toHaveCount(0)
})
