/**
 * Issue 357: the lists of bookings and the budget get the height of the map. The
 * map waits below them and comes back as it was.
 */
import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { isMobile } from '@test/helpers/is-mobile'
import { restingCamera } from '@test/helpers/map-camera'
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

async function open(page: Page, date: string): Promise<void> {
  await page.route(/^https:/, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.clock.install({ time: instantAt(date, '13:30', LISBON) })
  await page.goto('/trips/portugal-sample')
  const canvas = page.locator('.maplibregl-canvas')
  await expect(canvas).toBeVisible()
  await restingCamera(page)
  await canvas.evaluate((element) => element.setAttribute('data-same', ''))
}

const tab = (page: Page, name: string) =>
  page.getByRole('tab', { name, exact: true })

for (const [name, date] of [
  ['the whole trip', '2027-05-01'],
  ['the strip of today', '2027-05-13'],
] as const) {
  test(`the bookings take the height of ${name}, and the map comes back`, async ({
    page,
  }) => {
    await open(page, date)
    const canvas = page.locator('.maplibregl-canvas[data-same]')
    const before = await restingCamera(page)
    const box = await canvas.boundingBox()
    await tab(page, 'bookings').tap()
    await expect(canvas).toBeHidden()
    const first = page.getByRole('tabpanel').getByText('Flight to Lisbon')
    await expect(first).toBeInViewport({ ratio: 1 })
    await tab(page, 'budget').tap()
    await expect(canvas).toBeHidden()

    await tab(page, 'plan').tap()
    await expect(canvas).toBeVisible()
    // The map fits its new place in the next frame. It must not stay wrong.
    await expect
      .poll(() => canvas.boundingBox(), { timeout: 1_000 })
      .toEqual(box)
    const after = await restingCamera(page)
    expect(after.lng).toBeCloseTo(before.lng, 5)
    expect(after.lat).toBeCloseTo(before.lat, 5)
    expect(after.zoom).toBeCloseTo(before.zoom, 5)
  })
}

test('a day that a person closed stays closed after another tab', async ({
  page,
}) => {
  await open(page, '2027-05-13')
  const close = page.getByRole('button', { name: 'Close this day' })
  await close.tap()
  await page.getByRole('button', { name: /^Day 5/ }).tap()
  await expect(page.getByText('Tile hall at São Bento Station')).toBeVisible()

  await tab(page, 'bookings').tap()
  await tab(page, 'plan').tap()
  await expect(page.getByText('Tile hall at São Bento Station')).toBeVisible()
  await expect(close).toHaveCount(1)
})

test('nothing of the map stays beside the handle of the full list', async ({
  page,
}) => {
  await open(page, '2027-05-01')
  const handle = page.getByRole('slider')
  await handle.press('ArrowUp')
  await expect(handle).toHaveAttribute('aria-valuenow', '100')
  await expect(page.locator('.maplibregl-canvas')).toBeHidden()
  await expect(page.getByTestId('destination-marker').first()).toBeHidden()

  await handle.press('ArrowDown')
  await expect(page.locator('.maplibregl-canvas[data-same]')).toBeVisible()
})
