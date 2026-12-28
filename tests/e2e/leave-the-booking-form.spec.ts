import { expect, test, type Page } from '@playwright/test'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

// Issue 460: the form of a booking dropped unsaved words without a question.
const TRIP = '/trips/portugal-sample'
const BOOKING = `${TRIP}/bookings/sample-hotel-lisbon`

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true })

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })
const question = (page: Page) =>
  page.getByRole('group', { name: 'Leave without saving?' })
const company = (page: Page) => page.getByLabel('Company')
const goBack = (page: Page) => page.evaluate(() => history.back())

test.beforeEach(async ({ page }) => {
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.goto(BOOKING)
  await button(page, 'Edit').tap()
  await expect(company(page)).toHaveValue('Example Stays')
})

test('each way out asks first, and "Keep writing" keeps the words', async ({
  page,
}) => {
  await company(page).fill('Half a name')
  const tabs = page.getByRole('navigation', { name: 'Main navigation' })
  const waysOut = [
    () => page.locator('form').getByRole('button', { name: 'Cancel' }).tap(),
    () => tabs.getByRole('link', { name: 'Trips' }).tap(),
    () => tabs.getByRole('link', { name: 'Settings' }).tap(),
    () => page.getByRole('link', { name: 'Back to bookings' }).tap(),
  ]
  for (const leave of waysOut) {
    await leave()
    await expect(question(page)).toBeInViewport({ ratio: 1 })
    const stay = question(page).getByRole('button', { name: 'Keep writing' })
    await expect(stay).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(question(page)).toHaveCount(0)
    await expect(company(page)).toHaveValue('Half a name')
    await expect(page).toHaveURL(new RegExp(BOOKING + '$'))
  }

  await tabs.getByRole('link', { name: 'Settings' }).tap()
  await question(page).getByRole('button', { name: 'Leave' }).tap()
  await expect(page).toHaveURL(/\/settings$/)
})

test('a step back asks, and a second one closes only the question', async ({
  page,
}) => {
  await page.goto(`${TRIP}?sheet=bookings`)
  await page.getByRole('button', { name: /Sample House Lisbon/ }).tap()
  await expect(page).toHaveURL(new RegExp(BOOKING + '$'))
  await button(page, 'Edit').tap()
  await company(page).fill('Half a name')

  await goBack(page)
  await expect(question(page)).toBeInViewport({ ratio: 1 })
  await goBack(page)
  await expect(question(page)).toHaveCount(0)
  await expect(company(page)).toHaveValue('Half a name')
  await expect(page).toHaveURL(new RegExp(BOOKING + '$'))

  await goBack(page)
  await question(page).getByRole('button', { name: 'Leave' }).tap()
  await expect(page).toHaveURL(/sheet=bookings$/)
  // It was one step back, so the booking is still one step ahead.
  await page.evaluate(() => history.forward())
  await expect(page).toHaveURL(new RegExp(BOOKING + '$'))
})

test('asks nothing without a change, and nothing after a save', async ({
  page,
}) => {
  await company(page).fill('Other')
  await company(page).fill('Example Stays')
  await button(page, 'Cancel').tap()
  await expect(company(page)).toHaveCount(0)

  await button(page, 'Edit').tap()
  await company(page).fill('New Stays')
  await button(page, 'Save booking').tap()
  await expect(company(page)).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to bookings' }).tap()
  await expect(page).toHaveURL(/sheet=bookings$/)
})

test('"Cancel" in the form of a new booking leads back to the list', async ({
  page,
}) => {
  await page.goto(`${TRIP}/bookings/new`)
  await page.getByLabel('Name', { exact: true }).fill('Half a booking')
  await button(page, 'Cancel').tap()
  await question(page).getByRole('button', { name: 'Leave' }).tap()
  await expect(page).toHaveURL(/sheet=bookings$/)
  await expect(page.getByText('Booking not found')).toHaveCount(0)
})

test('"Save" answers the question and takes it away', async ({ page }) => {
  await company(page).fill('New Stays')
  await page.getByRole('link', { name: 'Back to bookings' }).tap()
  await expect(question(page)).toBeVisible()
  await button(page, 'Save booking').tap()
  await expect(company(page)).toHaveCount(0)
  await expect(question(page)).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(BOOKING + '$'))
})

for (const [label, typed] of [
  ['Start', '2027-05-1'],
  ['Start time', '7:'],
])
  test(`a step back asks when the field "${label}" is half typed`, async ({
    page,
  }) => {
    await page.goto(`${TRIP}?sheet=bookings`)
    await page.getByRole('button', { name: /Sample House Lisbon/ }).tap()
    await button(page, 'Edit').tap()
    if (label === 'Start time') await button(page, 'Add a time to Start').tap()
    const field = page.getByLabel(label, { exact: true })
    await field.click()
    await field.press('ControlOrMeta+a')
    await field.pressSequentially(typed)

    // The calendar lies over the form, so the first step closes only the calendar.
    const calendar = page.locator('.date-field__icon-button').first()
    if (label === 'Start') {
      await expect(calendar).toHaveAttribute('aria-expanded', 'true')
      await goBack(page)
      await expect(calendar).toHaveAttribute('aria-expanded', 'false')
      await expect(field).toHaveValue(typed)
      await page.waitForTimeout(500)
    }
    await goBack(page)
    await expect(question(page)).toBeInViewport({ ratio: 1 })
    await question(page).getByRole('button', { name: 'Keep writing' }).tap()
    await expect(field).toHaveValue(typed)
  })
