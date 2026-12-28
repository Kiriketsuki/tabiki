import { expect, test, type Page } from '@playwright/test'
import { stubNetwork, zipSample } from '@test/helpers/real-database'

const LINE =
  'Safari can delete your trips after some weeks without a visit, so save a backup.'
const REMINDER = 'A week has passed since your last backup.'
const DAY = 24 * 60 * 60_000
const START = new Date('2027-02-01T12:00:00Z')

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
})

async function importTrip(page: Page): Promise<void> {
  // A tab in Safari gets no promise, and the test needs a file and no share window.
  await page.addInitScript(() => {
    // The notice about the offline copy would cover the line in the picture.
    localStorage.setItem('tabiki:told-works-without-signal', '1')
    Object.defineProperty(StorageManager.prototype, 'persisted', {
      value: () => Promise.resolve(false),
    })
    Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined })
  })
  await stubNetwork(page)
  await page.clock.setFixedTime(START)
  await page.goto('/import')
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample((_name, text) => text),
  })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.waitForURL(/\/trips\/portugal/)
}

test('Issue 538: Safari on an iPhone leads to a backup before the trips go', async ({
  page,
  browserName,
}) => {
  await importTrip(page)
  const line = page.getByText(LINE)
  await expect(line).toBeVisible()
  await page.getByRole('button', { name: 'Hide this' }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: `pictures/line-${browserName}.png` })

  await page.getByRole('link', { name: 'Save a backup' }).click()
  const titles = page.getByRole('heading', { level: 2 })
  // Only the home screen protects the trips completely.
  await expect(titles.first()).toHaveText('Home screen')
  await expect(titles.nth(1)).toHaveText('Backup')
  await expect(
    page.getByText('Safari does not delete your trips there.'),
  ).toBeVisible()
  await page.screenshot({
    path: `pictures/settings-${browserName}.png`,
    fullPage: true,
  })
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Back up everything' }).click()
  await download
  await expect(page.getByText('Last backup on this device')).toBeVisible()

  for (const days of [0, 6, 8, 40]) {
    await page.clock.setFixedTime(START.getTime() + days * DAY)
    await page.goto('/trips/portugal-sample')
    await expect(page.getByText('Arrive in Lisbon').first()).toBeVisible()
    await expect(line).toHaveCount(0)
    await page.goto('/trips')
    await expect(page.getByText('Portugal Sample').first()).toBeVisible()
    await expect(page.getByText(REMINDER)).toHaveCount(days < 7 ? 0 : 1)
  }
})

test('Issue 538: one tap hides the line on this device', async ({ page }) => {
  await importTrip(page)
  await expect(page.getByText(LINE)).toBeVisible()
  await page.getByRole('button', { name: 'Hide this' }).click()
  await expect(page.getByText(LINE)).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('Arrive in Lisbon').first()).toBeVisible()
  await expect(page.getByText(LINE)).toHaveCount(0)
})
