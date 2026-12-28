import { expect, test } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'
import { twoCodes } from '@test/helpers/import-values'
import {
  importSample,
  previewSample,
  stubNetwork,
} from '@test/helpers/real-database'

test.use({ viewport: { width: 390, height: 664 }, serviceWorkers: 'block' })
test.beforeEach(({ page }) => stubNetwork(page))

test('the preview names the price it skips and the booking keeps both codes', async ({
  page,
  browserName,
}) => {
  await previewSample(page, twoCodes)
  const start = page.getByRole('button', { name: 'Import', exact: true })
  await expect(start).toBeEnabled()
  try {
    const warning = page.getByRole('button', { name: '1 thing to check' })
    await expect(warning).toBeVisible()
    await warning.click()
    const issue = page.getByRole('listitem').filter({ hasText: 'line 28' })
    await expect(issue).toContainText(
      'Tabiki will skip the price of a booking on line 28.',
    )
    await expect(issue).toContainText('trip.trkip')
  } finally {
    await page.screenshot({ path: `pictures/price-${browserName}.png` })
  }
  await start.click()
  await page.waitForURL(/\/trips\/portugal-sample$/)
  await page.goto('/trips/portugal-sample/bookings/sample-flight-out')
  await expect(page.getByText('ABC, DEF', { exact: true })).toBeVisible()
})

test('a second import explains that a saved price keeps its currency', async ({
  page,
  browserName,
}) => {
  await importSample(page)
  await previewSample(page, (name, text) =>
    name === 'trip.trkip'
      ? text
          .replace('cost_amount: 240', 'cost_amount: 300')
          .replace('cost_currency: EUR', 'cost_currency: [[EUR]]')
      : text,
  )
  await page.getByRole('button', { name: '1 thing to check' }).click()
  const issue = page.getByRole('listitem').filter({ hasText: 'line 29' })
  await expect(issue).toContainText(
    'Tabiki keeps the saved price and currency.',
  )
  await page.screenshot({ path: `pictures/pair-${browserName}.png` })
})

test('a day without a date still opens with all its stops', async ({
  page,
  browserName,
}) => {
  const { backup, sql } = await sampleDevice()
  sql.exec(
    "UPDATE days SET date='' WHERE trip_id='portugal-sample' AND day_number=1",
  )
  const bytes = await backup.create()
  sql.close()
  await page.clock.setFixedTime(new Date('2027-05-11T10:00:00Z'))
  await page.goto('/settings')
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(bytes),
  })
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/trips/portugal-sample')
  try {
    await expect(page.locator('.day-list [aria-current="date"]')).toContainText(
      'Day 2',
    )
    await page
      .getByRole('button', { name: 'Open all days' })
      .click({ timeout: 15_000 })
    await page.getByRole('button', { name: /Metro to the hotel/ }).click()
    const stop = page.getByRole('dialog')
    await expect(stop).toContainText('Metro to the hotel')
    await expect(stop).toContainText('Day 8')
    expect(errors).toEqual([])
  } finally {
    await page.screenshot({ path: `pictures/undated-${browserName}.png` })
  }
})
