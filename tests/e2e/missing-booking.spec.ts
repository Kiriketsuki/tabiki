/** Issue 507: an address without a booking gives one page with one way on. */
import { expect, test } from './fixtures'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

test('an address without a booking says so once and leads to the bookings', async ({
  page,
}) => {
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.goto('/trips/portugal-sample/bookings/unknown')
  const main = page.getByRole('main')
  await expect(
    main.getByRole('heading', { name: 'Booking not found' }),
  ).toBeVisible()
  await expect(main.getByRole('heading')).toHaveCount(1)
  await expect(main.getByText('New booking')).toHaveCount(0)
  await expect(main.getByRole('link')).toHaveCount(1)

  await main.getByRole('link', { name: 'See all bookings' }).click()
  await expect(page).toHaveURL(/portugal-sample\?sheet=bookings$/)
  await expect(page.getByText('Flight to Lisbon')).toBeVisible()
})

test('a missing booking has a title even at the largest size of text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.goto('/trips/portugal-sample/bookings/unknown')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '312%'
  })
  const title = page.getByRole('heading', { name: 'Booking not found' })
  await expect(title).toBeVisible()
  const size = await title.evaluate((el) =>
    parseFloat(getComputedStyle(el).fontSize),
  )
  expect(size).toBeGreaterThanOrEqual(64)
  await expect(
    page.getByRole('link', { name: 'See all bookings' }),
  ).toBeVisible()
})

test('a booking of an unknown trip opens the page of the missing trip', async ({
  emptyPage: page,
}) => {
  await page.goto('/trips/unknown/bookings/new')
  const main = page.getByRole('main')
  await expect(
    main.getByRole('heading', { name: 'This trip did not open' }),
  ).toBeVisible()
  await expect(main.getByRole('heading')).toHaveCount(1)
  await main.getByRole('link', { name: 'See all trips' }).click()
  await expect(page).toHaveURL(/\/$/)
})
