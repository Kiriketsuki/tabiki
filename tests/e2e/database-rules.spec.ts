import { expect, test, type Page, type TestInfo } from '@playwright/test'
import {
  importSample,
  openStoredDatabase,
  stubNetwork,
  uploadSample,
} from '@test/helpers/real-database'

// These tests use the real database. They must not set window.__e2e_db__.

const STOP = 'Arrive in Lisbon on EX101'

const linkFlightToStop = (name: string, text: string): string =>
  name === 'trip.trkip'
    ? text.replace(
        '- id: sample-flight-out',
        '- id: sample-flight-out\n    item_ids: [arrive-lisbon]',
      )
    : text

const removeBookings = (name: string, text: string): string =>
  name === 'trip.trkip' ? text.replace(/^bookings:\n(?: .*\n)*/m, '') : text

async function readCounts(page: Page, testInfo: TestInfo) {
  const file = testInfo.outputPath(`copy-${Date.now()}.db`)
  const database = await openStoredDatabase(page, file)
  const count = (sql: string) => Number(database.prepare(sql).get()?.['n'])
  const counts = {
    stop: count(`SELECT count(*) AS n FROM items WHERE id = 'arrive-lisbon'`),
    links: count('SELECT count(*) AS n FROM booking_item_links'),
    bookings: count('SELECT count(*) AS n FROM bookings'),
    withoutParent: database.prepare('PRAGMA foreign_key_check').all().length,
  }
  database.close()
  return counts
}

test.describe('Rules of the real database', () => {
  // Each test starts the real database up to three times.
  test.describe.configure({ timeout: 90_000 })

  test.beforeEach(async ({ page }) => {
    await stubNetwork(page)
    await importSample(page, linkFlightToStop)
  })

  test('a deleted stop takes its booking link and its routes along', async ({
    page,
  }, testInfo) => {
    // The routes of the stop are saved after the import.
    await expect
      .poll(async () => (await readCounts(page, testInfo)).links)
      .toBe(1)

    await page.getByRole('button', { name: 'Expand all' }).click()
    await page.getByText(STOP, { exact: true }).first().click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await page
      .getByRole('button', { name: 'Confirm Delete', exact: true })
      .click()

    await expect
      .poll(async () => (await readCounts(page, testInfo)).stop)
      .toBe(0)
    expect(await readCounts(page, testInfo)).toEqual({
      stop: 0,
      links: 0,
      bookings: 3,
      withoutParent: 0,
    })
  })

  test('a merge keeps the bookings that the file does not mention', async ({
    page,
  }, testInfo) => {
    await uploadSample(page, removeBookings)
    await page.getByRole('button', { name: /apply/i }).click()
    await page.waitForURL(/\/trips\/portugal/)

    expect(await readCounts(page, testInfo)).toEqual({
      stop: 1,
      links: 1,
      bookings: 3,
      withoutParent: 0,
    })
  })
})
