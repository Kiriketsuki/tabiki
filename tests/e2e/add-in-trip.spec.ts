/**
 * Issue 518: a new planner taps "Add" inside a trip and looks for a stop. The menu
 * had only "New trip" and "Import".
 */
import { expect, test, type Page } from '@playwright/test'
import {
  flightTrip,
  groupSeed,
  plannerSeed,
  SHARED_ID,
} from '@test/helpers/flight-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const TRIP = '/trips/portugal-sample'

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  serviceWorkers: 'block',
})

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })
const form = (page: Page) => page.getByRole('dialog', { name: 'New stop' })
const choices = (page: Page) => page.locator('.tab-bar .radial-fab__slice')

test('"Add" in the plan offers a stop and a booking first', async ({
  page,
}) => {
  await installSeededDb(page, plannerSeed(flightTrip()))
  await page.goto(TRIP)
  const add = button(page, 'Add to this trip')
  await add.tap()
  await expect(choices(page)).toHaveText([
    'Stop',
    'Booking',
    'New trip',
    'Import',
  ])
  for (const choice of await choices(page).all())
    await expect(choice).toBeInViewport({ ratio: 1 })

  await button(page, 'Add a stop').tap()
  await expect(form(page).getByLabel('Day', { exact: true })).not.toHaveValue(
    '',
  )
  await form(page).getByLabel('Name', { exact: true }).fill('Buy stamps')
  await form(page).getByRole('button', { name: 'Save' }).tap()
  await expect(form(page)).toHaveCount(0)

  await add.tap()
  await button(page, 'Add a booking').tap()
  await expect(page).toHaveURL(/\/bookings\/new$/)
  await expect(page.getByRole('heading', { name: 'New booking' })).toBeVisible()
})

test('"Stop" on the page of a booking leads to the plan and its form', async ({
  page,
}) => {
  await installSeededDb(page, plannerSeed(flightTrip()))
  await page.goto(`${TRIP}/bookings/sample-flight-out`)
  await button(page, 'Add to this trip').tap()
  await button(page, 'Add a stop').tap()
  await expect(page).toHaveURL(new RegExp(`${TRIP}$`))
  await expect(form(page)).toBeVisible()
  await form(page).getByRole('button', { name: 'Cancel' }).tap()
  await expect(form(page)).toHaveCount(0)

  // The form belongs to that one tap, so it does not come back.
  await page.getByRole('link', { name: 'Trips', exact: true }).tap()
  await page.goBack()
  await expect(button(page, 'Add to this trip')).toBeVisible()
  await expect(form(page)).toHaveCount(0)
})

test('"Stop" opens its form also after the question of a booking form', async ({
  page,
}) => {
  await installSeededDb(page, plannerSeed(flightTrip()))
  await page.goto(`${TRIP}/bookings/sample-flight-out`)
  await button(page, 'Edit').tap()
  await page.getByLabel('Booking code').fill('HALF')
  await button(page, 'Add to this trip').tap()
  await button(page, 'Add a stop').tap()
  const question = page.getByRole('group', { name: 'Leave without saving?' })
  await question.getByRole('button', { name: 'Leave' }).click()
  await expect(form(page)).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`${TRIP}$`))
})

test('the menu stays as it was for a friend and outside a trip', async ({
  page,
}) => {
  await installSeededDb(page, groupSeed(flightTrip(), true))
  for (const path of [`/trips/${SHARED_ID}`, '/', '/settings']) {
    await page.goto(path)
    if (path.includes(SHARED_ID))
      await expect(page.getByRole('tab', { name: 'plan' })).toBeVisible()
    await button(page, 'Add. New trip or import').tap()
    await expect(choices(page)).toHaveText(['New trip', 'Import'])
  }
})
