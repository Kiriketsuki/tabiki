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
type Moment = 'at the tap' | 'during the write' | 'at the end of the write'
const MOMENTS: Moment[] = [
  'at the tap',
  'during the write',
  'at the end of the write',
]

/** Opens the form of one stop and types a new name. */
async function typeNewName(page: Page): Promise<void> {
  await stubNetwork(page)
  await importSample(page)
  await page.getByRole('button', { name: 'Open all days' }).tap()
  await page.getByText(OLD_NAME, { exact: true }).first().tap(SLOW)
  await page.getByRole('button', { name: 'Edit', exact: true }).tap()
  await page.getByPlaceholder('Name of the stop').fill(NEW_NAME)
}

/** Only the button of the open form. The page can hold other windows. */
const saveButton = (page: Page) =>
  page
    .getByRole('dialog', { name: 'Edit stop' })
    .getByRole('button', { name: 'Save', exact: true })

/**
 * Taps "Save" and leaves the page at one moment of that save. The app also saves
 * routes in the background, so only a write that holds the new name counts.
 */
function saveAndLeave(
  button: HTMLElement | SVGElement,
  { name, moment }: { name: string; moment: Moment },
) {
  // Firefox stops the first page change when a second one follows.
  let isLeaving = false
  const leave = () => {
    if (isLeaving) return
    isLeaving = true
    window.location.replace('about:blank')
  }
  const bytes = [...new TextEncoder().encode(name)]
  const holdsName = (data: Uint8Array) =>
    data.some((_, at) => bytes.every((byte, i) => data[at + i] === byte))

  const { put } = IDBObjectStore.prototype
  let found = false
  IDBObjectStore.prototype.put = function (value: { data?: unknown }) {
    const request = put.call(this, value)
    if (!found && value.data instanceof Uint8Array && holdsName(value.data)) {
      found = true
      if (moment === 'during the write') leave()
      else this.transaction.addEventListener('complete', leave)
    }
    return request
  }
  button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  if (moment === 'at the tap') leave()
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

  for (const moment of MOMENTS) {
    test(`keeps the trip whole when the page goes away ${moment}`, async ({
      page,
      context,
    }, testInfo) => {
      await typeNewName(page)
      const left = page.waitForURL('about:blank', SLOW)
      await saveButton(page)
        .evaluate(saveAndLeave, { name: NEW_NAME, moment })
        // The page can go away before it answers.
        .catch(() => undefined)
      await left
      await page.close()

      const { name, ...rest } = await openAgain(
        context,
        testInfo.outputPath('trip.db'),
      )
      expect(rest).toEqual({ stops: STOPS, check: 'ok', broken: 0 })
      if (moment === 'at the end of the write') expect(name).toBe(NEW_NAME)
      else expect([OLD_NAME, NEW_NAME]).toContain(name)
      testInfo.annotations.push({ type: 'result', description: String(name) })
    })
  }
})
