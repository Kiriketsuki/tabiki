/**
 * Issue 89: the budget converts each booking with the rates of the service.
 * These tests use the real database, a mock of the service and the headers of the
 * live site. They must not set window.__e2e_db__.
 */
import { devices, expect, test, type Page } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'
import {
  addYenAndBudget,
  rateRows,
  TABLE,
} from '@test/helpers/two-currency-trip'
import { isMobile } from '@test/helpers/is-mobile'

const SERVICE = 'https://api.frankfurter.dev/**'
const BUDGET = '/trips/portugal-sample?sheet=budget'
const DAY_MS = 24 * 60 * 60 * 1000
// WebKit on Windows needs up to ten seconds to read the real database.
const SLOW = { timeout: 30_000 }

const booked = (page: Page) => page.getByTestId('budget-booked')
const age = (page: Page) => page.getByTestId('rate-age')
const skipped = (page: Page) => page.getByTestId('skipped-bookings')

async function mockService(
  page: Page,
  table: Readonly<Record<string, number>> = TABLE,
): Promise<string[]> {
  const requests: string[] = []
  await page.route(SERVICE, (route) => {
    requests.push(route.request().url())
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: rateRows(table),
    })
  })
  return requests
}

test.describe('Budget with two currencies at 390 by 664', () => {
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    isMobile,
    userAgent: devices['Pixel 7'].userAgent,
    serviceWorkers: 'block',
  })

  test.describe.configure({ timeout: 90_000 })

  test.beforeEach(async ({ page }) => {
    await stubNetwork(page)
    await importSample(page, addYenAndBudget)
  })

  test('shows the sum in the currency of the trip', async ({ page }) => {
    const requests = await mockService(page)
    await page.goto(BUDGET)

    await expect(booked(page)).toHaveText('SGD 1,716', SLOW)
    await expect(age(page)).toContainText(
      'exchange rates that Tabiki got today',
    )
    await expect(skipped(page)).toBeHidden()
    expect(requests).toEqual(['https://api.frankfurter.dev/v2/rates?base=EUR'])
  })

  test('shows the budget while the service does not answer', async ({
    page,
  }) => {
    await page.route(SERVICE, () => new Promise(() => undefined))
    await page.goto(BUDGET)

    await expect(booked(page)).toHaveText('SGD 0', SLOW)
    await expect(skipped(page)).toContainText('Made-up Ryokan, JPY 50,000')
  })

  test('uses the saved rates without a signal and says how old they are', async ({
    page,
  }) => {
    await mockService(page)
    await page.goto(BUDGET)
    await expect(booked(page)).toHaveText('SGD 1,716', SLOW)

    await page.unroute(SERVICE)
    await page.route(SERVICE, (route) => route.abort())
    await page.clock.setFixedTime(Date.now() + 12 * DAY_MS)
    await page.reload()

    await expect(booked(page)).toHaveText('SGD 1,716', SLOW)
    await expect(age(page)).toContainText('rates that Tabiki got 12 days ago')
    await expect(age(page)).toContainText('These rates are old')
  })

  test('names the booking that has no rate', async ({ page }) => {
    await mockService(page, { SGD: TABLE.SGD })
    await page.goto(BUDGET)

    await expect(booked(page)).toHaveText('SGD 1,316', SLOW)
    await expect(skipped(page).getByRole('listitem')).toHaveText([
      'Made-up Ryokan, JPY 50,000',
    ])
  })
})

test.describe('Budget form with two currencies at 390 by 664', () => {
  test.describe.configure({ timeout: 90_000 })
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    isMobile,
    userAgent: devices['Pixel 7'].userAgent,
    serviceWorkers: 'block',
  })

  const foodRow = (page: Page) =>
    page.locator('label', { hasText: 'Food' }).locator('xpath=..')

  test('converts the amount of a category, or says why it cannot', async ({
    page,
  }) => {
    await stubNetwork(page)
    await importSample(page)
    await page.goto(BUDGET)
    await page.getByRole('button', { name: 'Set up budget' }).tap(SLOW)
    await page.getByLabel('Budget', { exact: true }).fill('5000')
    await foodRow(page).locator('input').fill('50000')
    await foodRow(page).getByRole('combobox').selectOption('JPY')

    // Without a signal there is no rate. The form stays with all its values.
    const saveBudget = page.getByRole('button', { name: 'Save budget' })
    await saveBudget.tap()
    await expect(
      page.getByText('Tabiki has no exchange rate for JPY.'),
    ).toBeVisible(SLOW)
    await expect(foodRow(page).locator('input')).toHaveValue('50000')

    await mockService(page)
    await saveBudget.tap()
    const food = page.getByRole('listitem').filter({ hasText: 'Food' })
    await expect(food).toContainText('planned 400', SLOW)
  })
})

test('change a saved budget, and keep it after a reload', async ({ page }) => {
  await stubNetwork(page)
  await importSample(page)
  await page.goto(BUDGET)
  const total = page.getByLabel('Budget', { exact: true })
  await page.getByRole('button', { name: 'Set up budget' }).click()
  await total.fill('5000')
  await page.locator('#budget-food').fill('400')
  await page.getByRole('button', { name: 'Save budget' }).click()

  await page.getByRole('button', { name: 'Change' }).click(SLOW)
  await expect(total).toHaveValue('5000')
  await expect(page.locator('#budget-food')).toHaveValue('400')
  await total.fill('6000')
  await page.locator('#budget-food').fill('450')
  await page.getByRole('button', { name: 'Save budget' }).click()

  const food = page.getByRole('listitem').filter({ hasText: 'Food' })
  await expect(food).toContainText('planned 450', SLOW)
  await page.reload()
  await expect(food).toContainText('planned 450', SLOW)
  await expect(page.getByText('6,000', { exact: true })).toBeVisible()
})
