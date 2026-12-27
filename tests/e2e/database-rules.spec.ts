import { expect, test, type Page, type TestInfo } from '@playwright/test'
import {
  importSample,
  openStoredDatabase,
  stubNetwork,
  uploadSample,
} from '@test/helpers/real-database'

// These tests use the real database. They must not set window.__e2e_db__.

const STOP = 'Arrive in Lisbon on EX101'

// The bookings of the sample trip hold five links to its stops.
const LINKS = 5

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
    await importSample(page)
  })

  test('a deleted stop takes its booking link and its routes along', async ({
    page,
  }, testInfo) => {
    // The routes of the stop are saved after the import.
    await expect
      .poll(async () => (await readCounts(page, testInfo)).links)
      .toBe(LINKS)

    await page.getByRole('button', { name: 'Open all days' }).click()
    await page.getByText(STOP, { exact: true }).first().click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await page.getByRole('button', { name: 'Delete stop', exact: true }).click()

    await expect
      .poll(async () => (await readCounts(page, testInfo)).stop)
      .toBe(0)
    expect(await readCounts(page, testInfo)).toEqual({
      stop: 0,
      links: LINKS - 1,
      bookings: 3,
      withoutParent: 0,
    })
  })

  test('a merge keeps the bookings that the file does not mention', async ({
    page,
  }, testInfo) => {
    await uploadSample(page, removeBookings)
    await page.getByRole('button', { name: 'Save this trip' }).click()
    await page.waitForURL(/\/trips\/portugal/)

    expect(await readCounts(page, testInfo)).toEqual({
      stop: 1,
      links: LINKS,
      bookings: 3,
      withoutParent: 0,
    })
  })

  const fillDates = async (page: Page, dates: string[]) => {
    for (const [index, date] of dates.entries()) {
      const input = page.getByTestId('date-field-input').nth(index)
      await input.fill(date)
      await input.press('Tab')
    }
  }
  const tapDates = async (page: Page, dates: string[]) => {
    for (const [index, date] of dates.entries()) {
      await page.getByTestId('date-field-input').nth(index).tap()
      await page.locator(`[data-iso="${date}"]`).tap()
    }
  }
  const moves = [
    {
      choice: 'Move all stops with the trip',
      range: ['2027-05-17', '2027-05-23'],
      way: 'typed dates',
      setDates: fillDates,
    },
    {
      choice: 'Keep each stop on its date',
      range: ['2027-05-10', '2027-05-23'],
      way: 'a finger',
      setDates: tapDates,
    },
  ]
  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 664 }, hasTouch: true })

    test('a copy of the trip under a new name imports next to it', async ({
      page,
    }, testInfo) => {
      const before = await readCounts(page, testInfo)
      await uploadSample(page, (_name, text) =>
        text
          .replace(/^(slug|trip): portugal-sample$/m, '$1: lisbon-again')
          .replace(/^name: Portugal Sample$/m, 'name: Lisbon again'),
      )
      await page.waitForURL(/\/trips\/lisbon-again/)
      await page.getByRole('button', { name: 'Open all days' }).tap()
      await expect(page.getByText(STOP, { exact: true }).first()).toBeVisible()

      // The old stop is still there, and each trip has its own bookings and links.
      expect(await readCounts(page, testInfo)).toEqual({
        stop: before.stop,
        links: 2 * LINKS,
        bookings: 2 * before.bookings,
        withoutParent: 0,
      })
    })

    for (const { choice, range, way, setDates } of moves) {
      test(`a move of the trip with ${way} asks first: ${choice}`, async ({
        page,
      }, testInfo) => {
        const [firstDate, lastDate] = range
        await page.locator('.trip-detail__banner--tappable').tap()
        // The dialog gives this field the focus after it opens.
        await expect(page.getByLabel('Name')).toBeFocused()
        await setDates(page, ['2027-05-17', '2027-05-23'])
        await expect(page.getByTestId('date-field-panel')).toHaveCount(0)

        const save = page.getByRole('button', { name: 'Save', exact: true })
        await expect(
          page.getByText('Your trip moves 7 days later.'),
        ).toBeVisible()
        await save.tap()
        await expect(page.getByRole('alert')).toContainText(
          'Choose what happens with your stops.',
        )
        await page.getByText(choice, { exact: true }).tap()
        await save.tap()
        await expect(page.getByRole('dialog')).toHaveCount(0)

        const file = testInfo.outputPath('moved.db')
        const database = await openStoredDatabase(page, file)
        const saved = database
          .prepare(
            `SELECT min(date) AS first, max(date) AS last, count(*) AS days,
                  count(DISTINCT date) AS dates FROM days`,
          )
          .get()
        const stop = database
          .prepare(
            `SELECT days.date FROM items JOIN days ON days.id = items.day_id
           WHERE items.id = 'arrive-lisbon'`,
          )
          .get()
        database.close()
        expect(saved?.['first']).toBe(firstDate)
        expect(saved?.['last']).toBe(lastDate)
        expect(saved?.['days']).toBe(saved?.['dates'])
        expect(stop?.['date']).toBe(firstDate)
      })
    }
  })
})
