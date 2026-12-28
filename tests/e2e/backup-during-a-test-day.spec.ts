/**
 * Issue 270: a backup must hold the real plan. During a test day, the person ends the
 * test first, and one button leads there.
 */
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import { importSample, stubNetwork } from '@test/helpers/real-database'
import { isMobile } from '@test/helpers/is-mobile'
import { failFrame } from '@test/helpers/fail-frame'

// WebKit on Windows needs up to ten seconds to read the real database.
const SLOW = { timeout: 30_000 }

test.describe.configure({ timeout: 90_000 })
test.use({
  timezoneId: 'Asia/Singapore',
  viewport: { width: 360, height: 640 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

const tap = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).tap(SLOW)

test('one button ends the test day, and the backup then has the real plan', async ({
  page,
}) => {
  await saveRealPlan(page, false)
})

test('the person can choose the real plan even without the frame', async ({
  page,
}) => {
  await saveRealPlan(page, true)
})

async function saveRealPlan(page: Page, withoutFrame: boolean) {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'canShare', { value: () => false }),
  )
  await stubNetwork(page)
  await importSample(page)
  await page.clock.install({ time: new Date('2027-12-01T04:00:00Z') })
  await page.goto('/settings')

  await tap(page, 'Choose a day')
  const sheet = page.getByRole('dialog', { name: 'Test a travel day' })
  await sheet.getByLabel('Day', { exact: true }).selectOption('2027-05-13')
  await sheet.getByLabel('Time').fill('10:48')
  await tap(page, 'Start the test')
  await tap(page, 'Later')
  await tap(page, '15 min')
  await tap(page, 'Save new times')
  await expect(page.locator('.today-next__clock')).toHaveText('11:15', SLOW)

  if (withoutFrame) await failFrame(page)
  await page.goto('/settings')
  if (withoutFrame) {
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible(
      SLOW,
    )
  }
  await tap(page, 'Back up everything')
  const alert = page
    .getByRole('alert')
    .filter({ hasText: 'A test day changed the plan of Portugal Sample.' })
  await expect(alert).toBeVisible(SLOW)

  await tap(page, 'End the test day')
  await expect(alert).toHaveCount(0)
  await tap(page, 'Put the plan back')
  await expect(page.getByRole('dialog')).toHaveCount(0, SLOW)

  const download = page.waitForEvent('download', SLOW)
  await tap(page, 'Back up everything')
  const files = unzipSync(readFileSync(await (await download).path()))
  const { items } = JSON.parse(
    strFromU8(files['portugal-sample.trkip/records.json']),
  ) as { items: Array<{ id: string; time_start?: string }> }
  expect(items.find(({ id }) => id === 'tram-ride')?.time_start).toBe('11:00')
}
