/**
 * Issue 210: a person can close the page at any moment of a save. The trip must
 * stay whole, and an edit that the app shows as saved must be there again.
 * These tests use the real database. They must not set window.__e2e_db__.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import {
  importSample,
  openStoredDatabase,
  stubNetwork,
} from '@test/helpers/real-database'

const SLOW = { timeout: 30_000 }
const OLD_NAME = 'Lunch at the food market'
const NEW_NAME = 'Late lunch'
const STOPS = 40
const WRITES = [1, 2, 3, 4, 5]

/** Opens the form of one stop and types a new name. */
async function typeNewName(page: Page): Promise<void> {
  await stubNetwork(page)
  await importSample(page)
  await page.getByRole('button', { name: 'Open all days' }).tap()
  await page.getByText(OLD_NAME, { exact: true }).first().tap(SLOW)
  await page.getByRole('button', { name: 'Edit', exact: true }).tap()
  await page.getByPlaceholder('Name of the stop').fill(NEW_NAME)
}

const saveButton = (page: Page) =>
  page.getByRole('button', { name: 'Save', exact: true })

/** Leaves the page in the same task as the n-th write after this call. */
function leaveAtWrite(target: number): void {
  const { put } = IDBObjectStore.prototype
  let writes = 0
  IDBObjectStore.prototype.put = function (value: unknown) {
    const request = put.call(this, value)
    writes += 1
    if (writes === target) window.location.replace('about:blank')
    return request
  }
}

interface Stored {
  readonly name: unknown
  readonly stops: unknown
  readonly check: unknown
  readonly broken: number
}

/** Opens the app in a new page, as a person does later, and reads the database. */
async function openAgain(
  context: BrowserContext,
  file: string,
): Promise<Stored> {
  const page = await context.newPage()
  await stubNetwork(page)
  await page.goto('/')
  await expect(page.getByText('Portugal Sample').first()).toBeVisible(SLOW)
  const db = await openStoredDatabase(page, file)
  try {
    const read = (sql: string) => Object.values(db.prepare(sql).get() ?? {})[0]
    return {
      name: read("SELECT name FROM items WHERE id = 'lunch-market'"),
      stops: read('SELECT count(*) FROM items'),
      check: read('PRAGMA integrity_check'),
      broken: db.prepare('PRAGMA foreign_key_check').all().length,
    }
  } finally {
    db.close()
  }
}

test.describe('A page that closes during a save', () => {
  test.describe.configure({ timeout: 90_000 })
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true })

  test('keeps an edit that the app shows as saved', async ({
    page,
    context,
  }, testInfo) => {
    await typeNewName(page)
    await saveButton(page).tap()
    await expect(saveButton(page)).toBeHidden(SLOW)
    await page.close()

    expect(await openAgain(context, testInfo.outputPath('trip.db'))).toEqual({
      name: NEW_NAME,
      stops: STOPS,
      check: 'ok',
      broken: 0,
    })
  })

  for (const write of WRITES) {
    test(`keeps the trip whole when the page goes away at write ${write}`, async ({
      page,
      context,
    }, testInfo) => {
      await typeNewName(page)
      await page.evaluate(leaveAtWrite, write)
      await saveButton(page).tap()
      // A save with fewer writes ends, and the page stays.
      await Promise.race([
        page.waitForURL('about:blank', SLOW),
        expect(saveButton(page)).toBeHidden(SLOW),
      ])
      const left = page.url() === 'about:blank'
      await page.close()

      const { name, ...rest } = await openAgain(
        context,
        testInfo.outputPath('trip.db'),
      )
      expect(rest).toEqual({ stops: STOPS, check: 'ok', broken: 0 })
      if (left) expect([OLD_NAME, NEW_NAME]).toContain(name)
      else expect(name).toBe(NEW_NAME)
      testInfo.annotations.push({
        type: 'result',
        description: `left=${left} name=${String(name)}`,
      })
    })
  }
})
