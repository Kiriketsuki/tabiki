/**
 * Issue 69: a merge keeps the stops that the person has, on a phone too.
 * These tests use the real database. They must not set window.__e2e_db__.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { devices, expect, test, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { isMobile } from '@test/helpers/is-mobile'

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

const renameFirst: ChangeFile = (name, text) =>
  name === 'day-1.trkip'
    ? text.replace('Arrive in Lisbon on EX101', 'Land in Lisbon')
    : text

const emptyDay1: ChangeFile = (name, text) =>
  name === 'day-1.trkip'
    ? text.replace(/^items:\n[\s\S]*?(?=^\S)/m, 'items: []\n')
    : text

const OWN_TITLE = 'My Lisbon plan'
const nameDay1: ChangeFile = (name, text) =>
  name === 'day-1.trkip'
    ? text.replace(/^title: .*$/m, `title: '${OWN_TITLE}'`)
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
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample(change),
  })
  await page.getByRole('button', { name: 'Import', exact: true }).tap()
}

const stop = (page: Page, name: string | RegExp) =>
  page.getByRole('checkbox', { name })

/** Opens the trip and adds up the number of stops that each day shows. */
async function expectStops(page: Page, perDay: number[]): Promise<void> {
  await page.waitForURL(/\/trips\/portugal/)
  const counts = page.getByText(/^\d+ stops?$/)
  await expect(counts).toHaveText(perDay.map((count) => `${count} stops`))
}

test.describe('Merge of a changed trip at 390 by 664', () => {
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    isMobile,
    userAgent: devices['Pixel 7'].userAgent,
  })

  test.beforeEach(async ({ page }) => {
    await stubNetwork(page)
    await uploadSample(page)
    await expectStops(page, [6, 6, 6, 6, 6, 6, 4])
  })

  async function openMerge(page: Page, change: ChangeFile): Promise<void> {
    await uploadSample(page, change)
    await expect(page.getByText('Day 1 of 1 to compare')).toBeVisible()
  }

  test('keeps all 40 stops when the person leaves the choice as it is', async ({
    page,
  }) => {
    await openMerge(page, changeDay1)
    await expect(stop(page, 'Arrive in Lisbon on EX101')).toBeChecked()
    await expect(stop(page, 'Land in Lisbon')).not.toBeChecked()

    await page.getByRole('button', { name: 'Save this trip' }).tap()
    await expectStops(page, [6, 6, 6, 6, 6, 6, 4])

    await page.reload()
    await expectStops(page, [6, 6, 6, 6, 6, 6, 4])
  })

  test('shows an equal stop once, and "Keep both" adds the changed one only', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await openMerge(page, renameFirst)
    await expect(
      page.getByText('39 stops are the same. 1 is different.'),
    ).toBeVisible()
    await expect(page.getByText('The same in both')).toHaveCount(5)
    await expect(page.getByRole('checkbox')).toHaveCount(2)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320)

    // The keyboard goes from box to box and stops at no equal stop.
    await stop(page, 'Arrive in Lisbon on EX101').focus()
    await page.keyboard.press('Tab')
    await expect(stop(page, 'Land in Lisbon')).toBeFocused()
    await page.keyboard.press('Space')
    await expect(stop(page, 'Land in Lisbon')).toBeChecked()

    await page.getByRole('button', { name: 'Start again' }).tap()
    await page.getByRole('button', { name: 'Keep both' }).tap()
    await page.getByRole('button', { name: 'Save this trip' }).tap()
    await expectStops(page, [7, 6, 6, 6, 6, 6, 4])
    await page.reload()
    await expectStops(page, [7, 6, 6, 6, 6, 6, 4])
  })

  test('a stop that moved stands on one day, as the person decides', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    const text = readFileSync(join(SAMPLE_DIR, 'day-1.trkip'), 'utf8')
    const block = /^ {2}- id: sunset-view\n[\s\S]*?(?=^\S)/m.exec(text)![0]
    await uploadSample(page, (name, source) =>
      name === 'day-1.trkip'
        ? source.replace(block, '')
        : name === 'day-3.trkip'
          ? source.replace('items:\n', `items:\n${block}`)
          : source,
    )
    const moves = page.getByRole('region', { name: 'Stops on another day' })
    await expect(moves).toContainText(
      'Sunset from the viewpoint moved from day 1 to day 3.',
    )
    const stay = moves.getByRole('button', { name: 'Stay on day 1' })
    const move = moves.getByRole('button', { name: 'Move to day 3' })
    await expect(stay).toHaveAttribute('aria-pressed', 'true')
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320)

    await stay.focus()
    await page.keyboard.press('Tab')
    await expect(move).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(move).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText('Moves to day 3')).toBeVisible()

    await page.getByRole('button', { name: 'Save this trip' }).tap()
    await expectStops(page, [5, 6, 7, 6, 6, 6, 4])
  })

  test('a tap changes the stop of one side only', async ({ page }) => {
    await openMerge(page, changeDay1)
    await stop(page, 'Land in Lisbon').tap()
    await expect(stop(page, 'Land in Lisbon')).toBeChecked()
    await expect(stop(page, 'Arrive in Lisbon on EX101')).toBeChecked()

    await page.getByRole('button', { name: 'Save this trip' }).tap()
    await expectStops(page, [7, 6, 6, 6, 6, 6, 4])
  })

  test('asks for a stop when a tap turns off the last one of a day', async ({
    page,
  }) => {
    await openMerge(page, emptyDay1)
    const stops = page.getByRole('checkbox')
    await expect(stops).toHaveCount(6)
    for (const one of await stops.all()) await one.tap()

    await page.getByRole('button', { name: 'Save this trip' }).tap()

    await expect(
      page.getByText('Keep at least one stop on this day.'),
    ).toBeVisible()
    await expect(page).toHaveURL(/\/import$/)
    await page.goto('/trips/portugal-sample')
    await expectStops(page, [6, 6, 6, 6, 6, 6, 4])
  })

  test('"Take from the file" takes a day that has no stops', async ({
    page,
  }) => {
    await openMerge(page, emptyDay1)
    await page.getByRole('button', { name: 'Take from the file' }).tap()
    await page.getByRole('button', { name: 'Save this trip' }).tap()
    await expectStops(page, [0, 6, 6, 6, 6, 6, 4])
  })

  test('keeps the own title when a person swaps each stop by hand', async ({
    page,
  }) => {
    await openMerge(page, nameDay1)
    await page.getByRole('button', { name: 'Take from the file' }).tap()
    await page.getByRole('button', { name: 'Save this trip' }).tap()
    await expectStops(page, [6, 6, 6, 6, 6, 6, 4])
    await expect(page.getByText(OWN_TITLE, { exact: true })).toBeVisible()

    await openMerge(page, changeDay1)
    const stops = page.getByRole('checkbox')
    await expect(stops).toHaveCount(3)
    for (const one of await stops.all()) await one.tap()
    await page.getByRole('button', { name: 'Save this trip' }).tap()

    await expectStops(page, [5, 6, 6, 6, 6, 6, 4])
    await expect(page.getByText(OWN_TITLE, { exact: true })).toBeVisible()
  })
})
