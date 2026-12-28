/**
 * Issue 103: "Add day" makes the trip longer, and a person can remove an empty
 * day that is outside the trip dates.
 */
import { test, expect, type Page } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  serviceWorkers: 'block',
  reducedMotion: 'reduce',
})

const banner = (page: Page) => page.locator('.trip-detail__banner')
const warning = (page: Page) => page.locator('.date-range-warning')

async function open(page: Page): Promise<void> {
  await stubNetwork(page)
  await page.clock.setFixedTime(new Date('2027-04-27T12:00:00Z'))
  await importSample(page)
  await expect(banner(page)).toContainText('16 May 2027', { timeout: 20000 })
}

/** Leaves the last day outside the trip and without its stops and pins. */
async function strandLastDay(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const app = (
      document.querySelector('#app') as unknown as {
        __vue_app__: { _context: { provides: Record<symbol, unknown> } }
      }
    ).__vue_app__
    const { provides } = app._context
    const db = Object.getOwnPropertySymbols(provides)
      .map((key) => provides[key] as { executeBatch?: unknown })
      .find((value) => value?.executeBatch) as {
      executeBatch(statements: { sql: string }[]): Promise<void>
    }
    const last = `(SELECT id FROM days WHERE date = '2027-05-16')`
    await db.executeBatch([
      { sql: `DELETE FROM items WHERE day_id IN ${last}` },
      { sql: `DELETE FROM pins WHERE day_id IN ${last}` },
      {
        sql: `UPDATE days SET title = '', body = '', cities = NULL,
              extra_fields = NULL WHERE date = '2027-05-16'`,
      },
      { sql: `UPDATE trips SET end_date = '2027-05-15'` },
    ])
  })
  await page.reload()
}

test('two quick taps on "Add day" give two days and new dates', async ({
  page,
}) => {
  test.setTimeout(90000)
  await open(page)
  const add = page.getByTestId('add-day')
  await add.tap()
  await add.tap()

  // Two saves in turn take some seconds in WebKit on a busy machine.
  await expect(banner(page))
    .toContainText('18 May 2027', { timeout: 20000 })
    .catch(async (error: unknown) => {
      console.log('ALERTS', await page.getByRole('alert').allInnerTexts())
      throw error
    })
  await expect(warning(page)).toHaveCount(0)
  await page.reload()
  await expect(banner(page)).toContainText('18 May 2027', { timeout: 20000 })
  await expect(warning(page)).toHaveCount(0)
})

test('a tap removes an empty day outside the trip dates', async ({ page }) => {
  test.setTimeout(90000)
  await open(page)
  await strandLastDay(page)

  const remove = page.getByRole('button', { name: 'Remove empty day' })
  await expect(warning(page)).not.toContainText('Their stops stay')
  await remove.tap()

  // The save and the read take some seconds in WebKit on a busy machine.
  await expect(warning(page)).toHaveCount(0, { timeout: 20000 })
  await page.reload()
  await expect(banner(page)).toContainText('15 May 2027', { timeout: 20000 })
  await expect(warning(page)).toHaveCount(0)
})
