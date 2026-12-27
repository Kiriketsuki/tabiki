/**
 * Issue 141: the check shows each reason that stops the import, and nobody can
 * start an import that Tabiki then refuses. These tests use the real database.
 */
import { devices, expect, test, type Page } from '@playwright/test'
import {
  importSample,
  previewSample,
  stubNetwork,
} from '@test/helpers/real-database'
import { isMobile } from '@test/helpers/is-mobile'

// WebKit on Windows needs up to ten seconds to read the real database.
const SLOW = { timeout: 30_000 }

const changeDay2 =
  (from: string, to: string) =>
  (name: string, text: string): string =>
    name === 'day-2.trkip' ? text.replace(from, to) : text
const sameDate = changeDay2("date: '2027-05-11'", "date: '2027-05-10'")

const importButton = (page: Page) =>
  page.getByRole('button', { name: 'Import', exact: true })

test.describe('Check before the import at 390 by 664', () => {
  test.describe.configure({ timeout: 90_000 })
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    isMobile,
    userAgent: devices['Pixel 7'].userAgent,
    serviceWorkers: 'block',
  })

  test.beforeEach(({ page }) => stubNetwork(page))

  test('names a day of another trip, and Back leads to a good import', async ({
    page,
  }) => {
    await previewSample(
      page,
      changeDay2('trip: portugal-sample', 'trip: other-trip'),
    )
    await expect(page.getByText('1 thing to correct')).toBeVisible()
    await expect(
      page.getByText('The day 2027-05-11 belongs to another trip.'),
    ).toBeVisible()
    await expect(importButton(page)).toBeDisabled()

    await page.getByRole('button', { name: 'Back' }).tap()
    await importSample(page)
  })

  test('is stricter for a trip that is already on the phone', async ({
    page,
  }) => {
    await previewSample(page, sameDate)
    await expect(page.getByText('1 thing to check')).toBeVisible()
    await expect(importButton(page)).toBeEnabled()

    await importSample(page)
    await previewSample(page, sameDate)
    await expect(
      page.getByText('Two days have the date 2027-05-10.'),
    ).toBeVisible(SLOW)
    await expect(importButton(page)).toBeDisabled()
  })
})
