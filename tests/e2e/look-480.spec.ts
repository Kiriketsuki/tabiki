/** Pictures only, for issue 480. This file never goes into main. */
import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { isMobile } from '@test/helpers/is-mobile'
import { serveTiles } from '@test/helpers/map-tiles'
import { previewSample, uploadSample } from '@test/helpers/real-database'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const LISBON = 'Europe/Lisbon'
test.use({ timezoneId: LISBON, viewport: { width: 390, height: 664 }, hasTouch: true, isMobile, serviceWorkers: 'block' })

const sample = seedOf(sampleTrip())
const other = (id: string, name: string, year: number, lat: number, lng: number, country: string) => ({
  trip: { ...sample.trips![0], id, slug: id, name, start_date: `${year}-03-01`, end_date: `${year}-03-09` },
  place: { ...sample.destinations![0], id: `${id}-d`, trip_id: id, name, country, lat, lng },
})
const more = [
  other('kyoto', 'Kyoto', 2025, 35, 135.7, 'Japan'),
  other('nairobi', 'Nairobi', 2026, -1.3, 36.8, 'Kenya'),
  other('sydney', 'Sydney', 2024, -33.8, 151.2, 'Australia'),
]

async function open(page: Page, path: string): Promise<void> {
  await serveTiles(page)
  await installSeededDb(page, {
    ...sample,
    ...(path === '/' && {
      trips: [...sample.trips!, ...more.map(({ trip }) => trip)],
      destinations: [...sample.destinations!, ...more.map(({ place }) => place)],
    }),
    budget_plans: [{ id: 'plan', trip_id: sample.trips![0].id, home_currency: 'EUR', total_amount: 2500, created_at: '2027-01-01T00:00:00.000Z', updated_at: '2027-01-01T00:00:00.000Z' }],
  })
  await page.clock.install({ time: instantAt(path === '/' ? '2027-04-01' : '2027-05-14', '13:05', LISBON) })
  await page.goto(path)
}
const change = (name: string, text: string) =>
  name === 'day-1.trkip' ? text.replace('Arrive in Lisbon on EX101', 'Land in Lisbon').replace('amount: 1800', 'amount: 2050') : text

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.use({ colorScheme: theme })
    const shot = async (page: Page, name: string, full = false) => {
      await page.waitForTimeout(700)
      await page.screenshot({ path: `pictures/${name}-${theme}.png`, fullPage: full })
    }
    test('trips', async ({ page }) => {
      await open(page, '/')
      await page.getByRole('button', { name: 'Filters and years' }).tap()
      await page.getByRole('button', { name: 'Asia', exact: true }).tap()
      await shot(page, '13-filters')
      await page.getByRole('button', { name: 'Asia', exact: true }).tap()
      await page.locator('.paper-map figcaption').scrollIntoViewIfNeeded()
      await shot(page, '14a-trips')
    })
    test('plan', async ({ page }) => {
      await open(page, '/trips/portugal-sample')
      await shot(page, '14b-plan')
      await page.getByRole('button', { name: 'By hour' }).tap()
      await shot(page, '10b-hours')
      await page.getByRole('button', { name: 'Whole trip' }).tap()
      await page.getByRole('button', { name: 'By day' }).tap()
      await page.locator('[data-item-id="tower-climb"]').first().tap()
      const more = page.getByText('Other bookings')
      await more.scrollIntoViewIfNeeded()
      await shot(page, '10a-stop')
    })
    test('days', async ({ page }) => {
      await open(page, '/trips/portugal-sample')
      await page.getByText('Close all days').or(page.getByLabel('Close this day')).first().tap()
      await page.locator('[data-day-toggle]').first().scrollIntoViewIfNeeded()
      await shot(page, '12a-days')
    })
    test('money', async ({ page }) => {
      await open(page, '/trips/portugal-sample')
      await page.getByRole('tab', { name: 'bookings' }).tap()
      await shot(page, '10a-bookings')
      await page.getByRole('tab', { name: 'budget' }).tap()
      await shot(page, '10a-budget')
    })
    test('today', async ({ page }) => {
      await open(page, '/trips/portugal-sample/today')
      await page.locator('.today-map figcaption, .paper-map figcaption').first().scrollIntoViewIfNeeded()
      await shot(page, '14c-today')
    })
    test('booking', async ({ page }) => {
      await open(page, '/trips/portugal-sample/bookings/sample-hotel-porto')
      await page.getByText('Other stops').scrollIntoViewIfNeeded()
      await shot(page, '12b-booking')
    })
    test('settings', async ({ page }) => {
      await open(page, '/settings')
      await page.getByText('What is in the file?').scrollIntoViewIfNeeded()
      await shot(page, '12c-settings')
    })
    test('import', async ({ page }) => {
      test.setTimeout(90_000)
      await serveTiles(page)
      await previewSample(page)
      await expect(page.getByText('Everything is fine')).toBeVisible()
      await shot(page, '15-check')
      await page.getByRole('button', { name: 'Import', exact: true }).tap()
      await page.waitForURL(/\/trips\/portugal/)
      await uploadSample(page, change)
      await expect(page.getByText(/different/).first()).toBeVisible({ timeout: 30_000 })
      await shot(page, '15-compare')
    })
  })
}
