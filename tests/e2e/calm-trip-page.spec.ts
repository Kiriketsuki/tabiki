/** Issue 390: the trip page says each thing one time and in its place. */
import { expect, test, type Page } from '@playwright/test'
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

async function open(page: Page, date: string): Promise<void> {
  await page.route(/^https:/, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.clock.install({ time: instantAt(date, '13:30', LISBON) })
  await page.goto('/trips/portugal-sample')
  await expect(page.locator('.maplibregl-canvas')).toBeVisible()
}

for (const [name, date] of [
  ['the whole trip', '2027-05-08'],
  ['the open day', '2027-05-13'],
] as const) {
  test(`the line on the saved map stands below the map of ${name}`, async ({
    page,
  }) => {
    await open(page, date)
    const line = page.getByRole('button', {
      name: 'Save the map for use without a signal',
    })
    await expect(line).toBeVisible()
    // The canvas also lies behind the list, so the frame shows where the map ends.
    await expect
      .poll(async () => {
        const top = (await line.boundingBox())?.y ?? 0
        const map = await page.locator('.trip-map-surface__frame').boundingBox()
        return map !== null && top >= map.y + map.height
      })
      .toBe(true)
    await page.getByRole('tab', { name: 'bookings' }).tap()
    await expect(line).toBeHidden()
    await page.getByRole('tab', { name: 'plan' }).tap()
    await line.tap()
    await expect(
      page.getByRole('dialog', { name: 'Map without a signal' }),
    ).toBeVisible()
  })
}

test('the list does not move after it appears', async ({ page }) => {
  await page.addInitScript(() => {
    const places: number[] = []
    Object.assign(window, { places })
    const look = () => {
      const row = document.querySelector('.day-list')
      if (row) places.push(Math.round(row.getBoundingClientRect().top))
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await open(page, '2027-05-08')
  await expect(page.locator('.map-margin .reminder')).toBeVisible()
  await page.clock.runFor(1_000)
  const places = await page.evaluate(
    () => (window as unknown as { places: number[] }).places,
  )
  expect(places.length).toBeGreaterThan(5)
  expect([...new Set(places)]).toHaveLength(1)
})

test('a booked stop leads to its code and back to the plan', async ({
  page,
}) => {
  await open(page, '2027-05-01')
  await page.getByRole('button', { name: /^Day 2/ }).tap()
  await page.getByRole('button', { name: /Jerónimos Monastery/ }).tap()
  const stop = page.getByRole('dialog', { name: 'Jerónimos Monastery' })
  await expect(stop.getByText('No bookings yet')).toHaveCount(0)
  await expect(stop.getByText(/Booked/)).toHaveText(
    'Booked. No code or ticket saved.',
  )
  await stop.getByRole('link', { name: 'Add the code or the ticket' }).tap()

  const field = page.getByLabel('Booking code')
  await expect(field).toBeFocused()
  await field.fill('made-up-7')
  await page.getByRole('button', { name: 'Save code' }).tap()
  await expect(page.getByText('made-up-7')).toBeVisible()
  await page.getByRole('link', { name: 'Back to the plan' }).tap()
  await expect(page).toHaveURL(/\/trips\/portugal-sample\?stop=/)
  await expect(page.getByRole('tab', { name: 'plan' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
})

test('a grey stop has no line, and a person sees each view of the plan', async ({
  page,
}) => {
  await open(page, '2027-05-13')
  const start = page.locator('[data-mark="past"] .stop__start').first()
  await expect(start).toHaveCSS('text-decoration-line', 'none')

  const views = page.getByRole('group', { name: 'Show the plan' })
  for (const name of ['By hour', 'By day', 'Whole trip'])
    await expect(views.getByRole('button', { name })).toBeVisible()
  await views.getByRole('button', { name: 'Whole trip' }).tap()
  await expect(page.locator('.plan-trip-overview')).toBeVisible()
  // The way back stays in sight below the long view.
  await expect(views.getByRole('button', { name: 'By day' })).toBeInViewport({
    ratio: 1,
  })
  await views.getByRole('button', { name: 'By day' }).tap()
  await expect(page.locator('.day-list__entry')).toHaveCount(7)
})
