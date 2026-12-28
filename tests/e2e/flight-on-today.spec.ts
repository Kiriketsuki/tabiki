import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import {
  flightTrip,
  groupSeed,
  plannerSeed,
  SHARED_ID,
} from '@test/helpers/flight-trip'
import { installSeededDb, type SeedData } from '@test/helpers/seeded-db'

// Issue 444: a person at the airport sees the terminal and the seat on Today.
const BEFORE = 'Terminal 2, seat 14A'
const AFTER = 'Arrives at terminal 1'

test.use({
  viewport: { width: 320, height: 568 },
  hasTouch: true,
  timezoneId: 'Europe/Lisbon',
})

async function openToday(
  page: Page,
  slug: string,
  seed: Partial<SeedData>,
  date: string,
  time: string,
): Promise<void> {
  await installSeededDb(page, seed)
  await page.clock.install({ time: instantAt(date, time, 'Europe/Lisbon') })
  await page.goto(`/trips/${slug}/today`)
  await expect(page.locator('.today-next')).toBeVisible()
}

async function expectMapsInSight(page: Page): Promise<void> {
  const maps = await page
    .locator('.today-next')
    .getByRole('link', { name: 'Open in Maps' })
    .boundingBox()
  const bar = await page.getByRole('navigation').last().boundingBox()
  expect(maps!.y + maps!.height).toBeLessThanOrEqual(bar!.y)
}

const planner = plannerSeed(flightTrip())
const inTheTrip = {
  departure_time: '2027-05-10T09:10',
  arrival_time: '2027-05-10T10:00',
}

test('the planner sees the terminal and the seat, and then the arrival', async ({
  page,
}) => {
  await openToday(
    page,
    'portugal-sample',
    plannerSeed(flightTrip(inTheTrip)),
    '2027-05-10',
    '09:08',
  )
  await expect(page.getByText(BEFORE, { exact: true })).toBeVisible()
  await expectMapsInSight(page)

  await page.clock.runFor(3 * 60_000)
  await expect(page.getByText(AFTER, { exact: true })).toBeVisible()
  await expect(page.getByText(BEFORE)).toHaveCount(0)
})

test('the line leaves "Open in Maps" in sight in the air', async ({ page }) => {
  await openToday(page, 'portugal-sample', planner, '2027-05-10', '08:30')
  await expect(page.getByText(AFTER, { exact: true })).toHaveCount(1)
  // The flight above the next stop has the same code, so it stands there once.
  await expect(page.getByText('EXAMPLE1', { exact: true })).toHaveCount(1)
  await expectMapsInSight(page)
})

for (const [name, codes, text] of [
  ['with', true, BEFORE],
  ['without', false, 'Terminal 2'],
] as const)
  test(`the group sees the line ${name} the booking codes`, async ({
    page,
  }) => {
    const seed = groupSeed(flightTrip(), codes)
    await openToday(page, SHARED_ID, seed, '2027-05-09', '20:00')
    await expect(page.locator('.today-flight')).toHaveText(text)
    if (!codes) await expect(page.locator('body')).not.toContainText('14A')
  })
