import { expect, test, type Page } from '@playwright/test'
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

const resizeNotice =
  'ResizeObserver loop completed with undelivered notifications.'

async function openStopOnDayEight(page: Page, date: string) {
  const { backup, sql } = await sampleDevice()
  sql
    .prepare(
      "UPDATE days SET date=? WHERE trip_id='portugal-sample' AND day_number=1",
    )
    .run(date)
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
  let expanding = false
  let notices = 0
  page.on('pageerror', (error) => {
    if (expanding && error.message === resizeNotice) notices++
    else errors.push(error.message)
  })
  await page.goto('/trips/portugal-sample')
  await expect(page.locator('.day-list [aria-current="date"]')).toContainText(
    'Day 2',
  )
  expanding = true
  await page
    .getByRole('button', { name: 'Open all days' })
    .click({ timeout: 15_000 })
  await page.getByRole('button', { name: /Metro to the hotel/ }).click()
  expanding = false
  const stop = page.getByRole('dialog')
  await expect(stop).toContainText('Metro to the hotel')
  await expect(stop).toContainText('Day 8')
  expect(errors).toEqual([])
  return notices
}

test('a day without a date still opens with all its stops', async ({
  browser,
  page,
  browserName,
}) => {
  let allowed = 0
  if (browserName === 'webkit') {
    // One day beyond the trip puts the same stop on Day 8 with a valid date.
    // Only count a delayed resize if WebKit reports it on that page too.
    const dated = await browser.newPage()
    try {
      await stubNetwork(dated)
      allowed = await openStopOnDayEight(dated, '2027-05-17')
      await dated.screenshot({ path: 'pictures/dated-webkit.png' })
      expect(allowed).toBeLessThanOrEqual(1)
    } finally {
      await dated.close()
    }
  }
  try {
    const notices = await openStopOnDayEight(page, '')
    if (browserName === 'webkit') {
      console.log(
        `Resize notices during expansion with a date ${allowed}, without a date ${notices}.`,
      )
    }
    expect(notices).toBeLessThanOrEqual(allowed)
  } finally {
    await page.screenshot({ path: `pictures/undated-${browserName}.png` })
  }
})
