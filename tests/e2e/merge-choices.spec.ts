/**
 * Issue 69: a merge keeps the stops that the person has, on a phone too.
 * These tests use the real database. They must not set window.__e2e_db__.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'

const SAMPLE_DIR = 'tests/fixtures/portugal-sample'

type ChangeFile = (name: string, text: string) => string

function zipSample(change: ChangeFile): Buffer {
  const files = readdirSync(SAMPLE_DIR).map((name) => [
    name,
    strToU8(change(name, readFileSync(join(SAMPLE_DIR, name), 'utf8'))),
  ])
  return Buffer.from(
    zipSync(Object.fromEntries(files) as Record<string, Uint8Array>),
  )
}

/** Gives the first stop of day 1 a new name and removes the last stop. */
const changeDay1: ChangeFile = (name, text) =>
  name === 'day-1.trkip'
    ? text
        .replace('Arrive in Lisbon on EX101', 'Land in Lisbon')
        .replace(/^ {2}- id: sunset-view\n[\s\S]*?(?=^\S)/m, '')
    : text

async function stubNetwork(page: Page): Promise<void> {
  await page.route(/^https:\/\//, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
}

async function uploadSample(
  page: Page,
  change: ChangeFile = (_name, text) => text,
): Promise<void> {
  await page.goto('/import')
  await page.getByRole('button', { name: 'Upload', exact: true }).tap()
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample(change),
  })
  await page.getByRole('button', { name: 'Next' }).tap()
  await page.getByRole('button', { name: 'Import', exact: true }).tap()
}

const stop = (page: Page, name: string | RegExp) =>
  page.getByRole('checkbox', { name })

/** Opens the trip and adds up the number of stops that each day shows. */
async function expectStops(page: Page, perDay: number[]): Promise<void> {
  await page.waitForURL(/\/trips\/portugal/)
  const counts = page.getByText(/^\d+ items?$/)
  await expect(counts).toHaveText(perDay.map((count) => `${count} items`))
}

test.describe('Merge of a changed trip at 390 by 664', () => {
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    isMobile: true,
    userAgent: devices['Pixel 7'].userAgent,
  })

  test.beforeEach(async ({ page }) => {
    await stubNetwork(page)
    await uploadSample(page)
    await expectStops(page, [6, 6, 6, 6, 6, 6, 4])
    await uploadSample(page, changeDay1)
    await expect(page.getByText('Conflict 1 of 1')).toBeVisible()
  })

  test('keeps all 40 stops when the person leaves the choice as it is', async ({
    page,
  }) => {
    await expect(stop(page, 'Arrive in Lisbon on EX101')).toBeChecked()
    await expect(stop(page, 'Land in Lisbon')).not.toBeChecked()

    await page.getByRole('button', { name: 'Apply Merge' }).tap()
    await expectStops(page, [6, 6, 6, 6, 6, 6, 4])

    await page.reload()
    await expectStops(page, [6, 6, 6, 6, 6, 6, 4])
  })

  test('a tap changes the stop of one side only', async ({ page }) => {
    await stop(page, 'Land in Lisbon').tap()
    await expect(stop(page, 'Land in Lisbon')).toBeChecked()
    await expect(stop(page, 'Arrive in Lisbon on EX101')).toBeChecked()

    await page.getByRole('button', { name: 'Apply Merge' }).tap()
    await expectStops(page, [7, 6, 6, 6, 6, 6, 4])
  })
})
