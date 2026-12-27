/**
 * Issue 115: the file holds the cost of a stop in minor units, and a person reads
 * and types the plain amount. These tests use the real database. They must not
 * set window.__e2e_db__.
 */
import { devices, expect, test, type Page } from '@playwright/test'
import {
  importSample,
  openStoredDatabase,
  previewSample,
  stubNetwork,
} from '@test/helpers/real-database'
import { isMobile } from '@test/helpers/is-mobile'

// WebKit on Windows needs up to ten seconds to read the real database.
const SLOW = { timeout: 30_000 }
const LUNCH = 'Lunch at the food market'

/** Gives day 1 one cost in yen and one in Bahraini dinars. */
function threeCurrencies(name: string, text: string): string {
  if (name !== 'day-1.trkip') return text
  const change =
    (id: string, amount: number, currency: string) => (t: string) =>
      t.replace(
        new RegExp(
          `(- id: ${id}\n[\\s\\S]*?cost:\n +amount: )\\d+(\n +currency: )\\w+`,
        ),
        `$1${amount}$2${currency}`,
      )
  return change(
    'metro-to-hotel',
    1234,
    'BHD',
  )(change('river-square', 1200, 'JPY')(text))
}

const costOf = (page: Page) => page.getByText(/^Price:/).locator('xpath=..')
const amountField = (page: Page) => page.locator('input[inputmode="decimal"]')
const save = (page: Page) =>
  page.getByRole('button', { name: 'Save', exact: true })

async function openStop(page: Page, name: string): Promise<void> {
  await page.getByText(name, { exact: true }).first().tap(SLOW)
  await expect(page.getByRole('heading', { name })).toBeVisible()
}

test.describe('Cost of a stop at 390 by 664', () => {
  test.describe.configure({ timeout: 90_000 })
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    isMobile,
    userAgent: devices['Pixel 7'].userAgent,
    serviceWorkers: 'block',
  })

  test.beforeEach(async ({ page }) => {
    await stubNetwork(page)
  })

  test('shows and saves plain amounts in the stop window', async ({
    page,
  }, info) => {
    await importSample(page, threeCurrencies)
    await page.getByRole('button', { name: 'Open all days' }).tap(SLOW)

    for (const [stop, cost] of [
      ['Metro to the hotel', '1.234 BHD'],
      ['Walk along the river to the square', '1200 JPY'],
      [LUNCH, '18.00 EUR'],
    ]) {
      await openStop(page, stop)
      await expect(costOf(page)).toContainText(cost)
      if (stop !== LUNCH) await page.keyboard.press('Escape')
    }

    await page.getByRole('button', { name: 'Edit', exact: true }).tap()
    await expect(amountField(page)).toHaveValue('18.00')
    await amountField(page).fill('20.505')
    await expect(
      page.getByText('Write at most 2 decimals for EUR.'),
    ).toBeVisible()
    await expect(save(page)).toBeDisabled()
    await amountField(page).fill('20.5')
    await save(page).tap()
    await expect(save(page)).toBeHidden(SLOW)

    await openStop(page, LUNCH)
    await expect(costOf(page)).toContainText('20.50 EUR')
    const database = await openStoredDatabase(page, info.outputPath('trip.db'))
    const saved = database
      .prepare('SELECT cost_amount, cost_currency FROM items WHERE id = ?')
      .get('lunch-market')
    expect({ ...saved }).toEqual({ cost_amount: 2050, cost_currency: 'EUR' })
    database.close()
  })

  test('adds up the costs of a day in the import preview', async ({ page }) => {
    await previewSample(page, threeCurrencies)

    await expect(
      page.getByRole('button', { name: 'Open Arrive in Lisbon' }),
    ).toContainText('EUR 18.00 + BHD 1.234 + JPY 1200')
  })

  test('takes plain amounts in the trip builder', async ({ page }) => {
    await page.goto('/import')
    await page.getByRole('button', { name: 'New', exact: true }).tap()
    await page.getByLabel('Name of the trip').fill('Portugal Sample')
    await page.getByRole('tab', { name: 'Days' }).tap()
    await page.getByRole('button', { name: 'Add day' }).tap()
    await page.getByRole('tab', { name: 'Stops' }).tap()
    await page.locator('.add-item-btn').tap()
    const name = page.locator('.add-item-form input').first()
    await expect(name).toBeFocused()
    await name.fill('Made-up lunch')
    await amountField(page).fill('20')
    await page.locator('[list="currencies-list"]').fill('EUR')
    await page.locator('.add-item-form .btn-primary').tap()
    await expect(page.locator('.item-cost')).toHaveText('EUR 20.00')

    await page.getByRole('tab', { name: 'Check' }).tap()
    await expect(page.locator('.review-item-cost')).toHaveText('EUR 20.00')
  })
})
