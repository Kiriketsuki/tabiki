/**
 * Issue 363: a traveller writes the name and the note of a day on the trip page.
 * These tests use the real database of the app.
 */
import { expect, test, type Page } from '@playwright/test'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { isMobile } from '@test/helpers/is-mobile'
import { importSample, stubNetwork } from '@test/helpers/real-database'

const SLOW = { timeout: 20_000 }

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})
test.describe.configure({ timeout: 90_000 })

test.beforeEach(async ({ page }) => {
  await stubNetwork(page)
  await importSample(page)
})

const tape = (page: Page) => page.locator('.open-day__notes')
const words = (page: Page) => page.getByRole('dialog', { name: /^Day 4 · Thu/ })
const field = (page: Page) => words(page).getByLabel('Note', { exact: true })
const save = (page: Page) =>
  words(page).getByRole('button', { name: 'Save', exact: true })

/** The list still moves right after an import, so a first tap can miss its row. */
async function openDay(page: Page): Promise<void> {
  const row = page.getByRole('button', { name: /^Day 4/ })
  const stop = page.getByText('Oceanário de Lisboa').first()
  await expect(row.or(stop).first()).toBeVisible(SLOW)
  await expect(async () => {
    if (await row.isVisible()) await row.tap({ timeout: 2_000 })
    await expect(stop).toBeVisible({ timeout: 2_000 })
  }).toPass(SLOW)
}

async function sql(page: Page, statement: string) {
  return page.evaluate(async (text) => {
    const root = document.querySelector('#app') as HTMLElement & {
      __vue_app__: { _context: { provides: Record<symbol, ISqliteAdapter> } }
    }
    const provided = root.__vue_app__._context.provides
    const key = Object.getOwnPropertySymbols(provided).find(
      ({ description }) => description === 'db',
    )
    if (!key) throw new Error('Missing database')
    return provided[key].execute(text)
  }, statement)
}

test('a person writes, reads and removes the note of a day', async ({
  page,
}) => {
  await openDay(page)
  await expect(tape(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Add a note' }).tap()
  await expect(field(page)).toBeFocused()
  const text = ['Castle first', 'Then tram 28', 'Buy tiles', 'Call Ana'].join(
    '\n',
  )
  await field(page).fill(text)
  await save(page).tap()
  await expect(words(page)).toHaveCount(0, SLOW)
  await expect(tape(page)).toBeFocused()
  await expect(page.getByRole('button', { name: 'Add a note' })).toHaveCount(0)

  // The tape shows three lines. The window shows the rest.
  const lines = await tape(page)
    .locator('span')
    .evaluate(
      (note) =>
        note.clientHeight /
        Number.parseFloat(getComputedStyle(note).lineHeight),
    )
  expect(Math.round(lines)).toBe(3)

  await page.reload()
  await openDay(page)
  await tape(page).tap()
  await expect(field(page)).toHaveValue(text)
  await field(page).fill('  ')
  await save(page).tap()
  await expect(words(page)).toHaveCount(0, SLOW)
  await expect(tape(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Add a note' })).toBeFocused()
})

test('a person gives a day another name from its heading', async ({ page }) => {
  await openDay(page)
  const heading = page.getByRole('heading', { name: /^Castle and aquarium/ })
  await heading.getByRole('button').tap()
  const name = words(page).getByLabel('Name of the day')
  await expect(name).toBeFocused()
  await name.fill('Belém by the river')
  await save(page).tap()
  await expect(words(page)).toHaveCount(0, SLOW)
  const renamed = page.getByRole('heading', { name: /^Belém by the river/ })
  await expect(renamed.getByRole('button')).toBeFocused()

  await page.reload()
  await openDay(page)
  await renamed.getByRole('button').tap()
  await name.fill('')
  await save(page).tap()
  await expect(page.getByRole('button', { name: 'Name this day' })).toBeVisible(
    SLOW,
  )
})

test('two windows never lose a text without a word', async ({ page }) => {
  await openDay(page)
  const second = await page.context().newPage()
  await stubNetwork(second)
  await second.goto(page.url())
  await openDay(second)
  await second.getByRole('button', { name: 'Add a note' }).tap()
  await field(second).fill('Mine')

  await page.bringToFront()
  await page.getByRole('button', { name: 'Add a note' }).tap()
  await field(page).fill('Yours')
  await save(page).tap()
  await expect(tape(page)).toContainText('Yours', SLOW)

  await second.bringToFront()
  await save(second).tap()
  await expect(words(second).getByRole('alert')).toContainText(
    'This day changed in another window.',
    SLOW,
  )
  await expect(field(second)).toHaveValue('Mine')
  await second.reload()
  await openDay(second)
  await expect(tape(second)).toContainText('Yours', SLOW)
})

test('a full phone gives a message and keeps the typed text', async ({
  page,
}) => {
  await openDay(page)
  await page.getByRole('button', { name: 'Add a note' }).tap()
  await field(page).fill('Do not lose this')
  // The page stores its route lines after it opens. They must not fill the phone first.
  await sql(
    page,
    `CREATE TRIGGER no_routes BEFORE INSERT ON routes
     BEGIN SELECT RAISE(IGNORE); END`,
  )
  await sql(page, 'CREATE TABLE padding (bytes BLOB)')
  await sql(
    page,
    `CREATE TRIGGER grow BEFORE UPDATE ON days
     BEGIN INSERT INTO padding VALUES (zeroblob(1000000)); END`,
  )
  const [row] = await sql(page, 'PRAGMA page_count')
  await sql(page, `PRAGMA max_page_count = ${Number(row.page_count)}`)
  await save(page).tap()

  const warning = page.getByRole('dialog', { name: 'This phone is full' })
  await expect(warning).toContainText('Your earlier saves are safe.', SLOW)
  await warning.getByRole('button', { name: 'Back' }).tap()
  await expect(field(page)).toHaveValue('Do not lose this')
  await expect(words(page).getByRole('alert')).toContainText('phone is full')

  await sql(page, 'PRAGMA max_page_count = 2147483646')
  await sql(page, 'DROP TRIGGER grow')
  await save(page).tap()
  await expect(tape(page)).toContainText('Do not lose this', SLOW)
})
