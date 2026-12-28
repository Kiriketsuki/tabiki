/** Issue 518: one line tells the planner which stops have no place on the map. */
import { expect, test } from '@playwright/test'
import { flightTrip, groupSeed, SHARED_ID } from '@test/helpers/flight-trip'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb, readSeededTables } from '@test/helpers/seeded-db'

const OFF_MAP = ['arrive-lisbon', 'tram-ride']

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  serviceWorkers: 'block',
})
test.beforeEach(({ page }) =>
  page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  ),
)

const withoutPlaces = (trip: ReturnType<typeof sampleTrip>) => ({
  ...trip,
  items: trip.items.map((item) =>
    OFF_MAP.includes(item.id)
      ? { ...item, location: { name: item.location?.name ?? item.name } }
      : item,
  ),
})

test('the map takes the focus and returns it to the chosen stop', async ({
  page,
}) => {
  await installSeededDb(page, seedOf(withoutPlaces(sampleTrip())))
  await page.goto('/trips/portugal-sample')
  const line = page.getByRole('button', { name: /not on the map/ })
  await line.press('Enter')
  const dialog = page.getByRole('dialog')
  const stop = dialog.getByRole('button', { name: /Arrive in Lisbon/ })
  await stop.press('Enter')
  await expect(dialog.getByRole('heading', { name: /Where is/ })).toBeVisible()
  await expect
    .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)))
    .toBe(true)
  await page.keyboard.press('Escape')
  await expect(stop).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(line).toBeFocused()
})

test('the list gets shorter with each place, and the line goes away', async ({
  page,
}) => {
  await installSeededDb(page, seedOf(withoutPlaces(sampleTrip())))
  await page.goto('/')
  await page.locator('[data-trip-id="portugal-sample"]').tap()
  const line = page.getByRole('button', { name: /not on the map/ })
  await expect(line).toHaveText('2 stops are not on the map.')
  await line.tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /Arrive in Lisbon/ }).tap()
  const take = dialog.getByRole('button', {
    name: 'Take the middle of the map',
  })
  await expect(
    dialog.getByRole('heading', { name: 'Where is Lisbon Airport?' }),
  ).toBeVisible()

  // A step back leads from the map to the list, and not out of the plan.
  await expect(take).toBeEnabled()
  await page.evaluate(() => history.back())
  await expect(dialog.getByText('Choose a stop')).toBeVisible()
  await page.waitForTimeout(500)
  await dialog.getByRole('button', { name: /Arrive in Lisbon/ }).tap()
  await take.tap()

  await expect(dialog.locator('.paper-row')).toHaveCount(1)
  await dialog.locator('.paper-row').tap()
  await take.tap()
  await expect(dialog).toHaveCount(0)
  await expect(line).toHaveCount(0)

  const { items } = await readSeededTables(page)
  for (const id of OFF_MAP) {
    expect(items.find((item) => item['id'] === id)).toMatchObject({
      location_lat: expect.any(Number) as unknown,
      location_lng: expect.any(Number) as unknown,
    })
  }
})

test('a friend does not see the line', async ({ page }) => {
  await installSeededDb(page, groupSeed(withoutPlaces(flightTrip()), true))
  await page.goto(`/trips/${SHARED_ID}`)
  await expect(page.getByRole('tab', { name: 'plan' })).toBeVisible()
  await expect(page.getByText(/not on the map/)).toHaveCount(0)
})
