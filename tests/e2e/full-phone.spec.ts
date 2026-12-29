import { expect, test, type Page } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  serviceWorkers: 'block',
})

async function sql(page: Page, statement: string) {
  return page.evaluate(async (statement) => {
    // Use the same live SQLite connection as the form. The limit is per connection.
    const root = document.querySelector('#app') as HTMLElement & {
      __vue_app__: { _context: { provides: Record<symbol, ISqliteAdapter> } }
    }
    const provided = root.__vue_app__._context.provides
    const key = Object.getOwnPropertySymbols(provided).find(
      (s) => s.description === 'db',
    )
    if (!key) throw new Error('Missing database')
    return provided[key].execute(statement)
  }, statement)
}

async function fillPhone(
  page: Page,
  operation:
    | 'INSERT ON bookings'
    | 'INSERT ON booking_item_links'
    | 'INSERT ON days'
    | 'INSERT ON routes',
) {
  // Force SQLite to allocate more pages during the actual form write.
  await sql(page, 'CREATE TABLE padding (bytes BLOB)')
  await sql(
    page,
    `CREATE TRIGGER grow BEFORE ${operation}
    BEGIN INSERT INTO padding VALUES (zeroblob(1000000)); END`,
  )
  const [row] = await sql(page, 'PRAGMA page_count')
  await sql(page, 'PRAGMA max_page_count = ' + Number(row.page_count))
}

test.beforeEach(async ({ page }) => {
  await stubNetwork(page)
})

test('keeps the trip form open behind the storage warning', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New trip or import' }).tap()
  await page.getByRole('button', { name: 'Start a new trip' }).tap()
  const trip = page.getByRole('dialog', { name: 'New trip' })
  await trip.getByLabel('Name').fill('Portugal Sample')
  await fillPhone(page, 'INSERT ON days')
  const create = trip.getByRole('button', { name: 'Create trip' })
  await create.tap()
  const warning = page.getByRole('dialog', { name: 'This phone is full' })
  await warning.getByRole('button', { name: 'Back' }).tap()
  await expect(trip.getByLabel('Name')).toHaveValue('Portugal Sample')
  await expect(create).toBeEnabled()
  expect(await sql(page, 'SELECT name FROM trips')).toEqual([])
  expect(await sql(page, 'SELECT id FROM days')).toEqual([])
  await sql(page, 'PRAGMA max_page_count = 2147483646')
  await sql(page, 'DROP TRIGGER grow')
  await create.tap()
  await expect(
    page.getByRole('heading', { name: 'Portugal Sample' }).first(),
  ).toBeVisible()
  expect(await sql(page, 'SELECT name FROM trips')).toEqual([
    { name: 'Portugal Sample' },
  ])
  expect(await sql(page, 'SELECT id FROM days')).toHaveLength(2)
})

test('keeps the saved booking and the draft after a real full disk error', async ({
  page,
}, info) => {
  await importSample(page)
  await page.goto('/trips/portugal-sample/bookings/sample-flight-out')
  await page.getByRole('button', { name: 'Edit', exact: true }).tap()
  const name = page.getByLabel('Name', { exact: true })
  await name.fill('Evening flight to Lisbon')
  await page.getByRole('button', { name: 'Choose stops' }).tap()
  const link = page.getByRole('checkbox', { name: /^Add/ }).last()
  if (!(await link.isChecked())) await link.tap()
  const links =
    "SELECT item_id FROM booking_item_links WHERE booking_id='sample-flight-out' ORDER BY item_id"
  const original = await sql(page, links)
  await fillPhone(page, 'INSERT ON booking_item_links')
  const save = page.getByRole('button', { name: 'Save booking' })
  await save.tap()
  const dialog = page.getByRole('dialog', { name: 'This phone is full' })
  await expect(dialog).toContainText('Your earlier saves are safe.')
  await expect(dialog).toContainText('Free some space and try again.')
  await expect(dialog.getByRole('button', { name: /map/i })).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText(
    /database or disk|SQLITE_FULL|QuotaExceededError/i,
  )
  await page.screenshot({ path: info.outputPath('full-phone.png') })
  const query = "SELECT name FROM bookings WHERE id = 'sample-flight-out'"
  expect(await sql(page, query)).toEqual([{ name: 'Flight to Lisbon' }])
  expect(await sql(page, links)).toEqual(original)
  await page.keyboard.press('Escape')
  await expect(name).toHaveValue('Evening flight to Lisbon')
  await expect(link).toBeChecked()
  await sql(page, 'PRAGMA max_page_count = 2147483646')
  await sql(page, 'DROP TRIGGER grow')
  await save.tap()
  await expect(
    page.getByRole('heading', { name: 'Evening flight to Lisbon' }).first(),
  ).toBeVisible()
  expect(await sql(page, query)).toEqual([{ name: 'Evening flight to Lisbon' }])
  expect(await sql(page, links)).toHaveLength(original.length + 1)
})

test('offers to remove only a saved map and keeps the new booking open', async ({
  page,
}, info) => {
  await importSample(page)
  await page.goto('/trips/portugal-sample/bookings/new')
  const name = page.getByLabel('Name', { exact: true })
  await name.fill('Lisbon walking tour')
  await page.evaluate(async () => {
    const trip = 'portugal-sample'
    const cache = 'tabiki-map-' + trip + ':' + crypto.randomUUID()
    await (
      await caches.open(cache)
    ).put(
      '/__map/0/0/0',
      new Response('abc', { headers: { 'Content-Length': '3' } }),
    )
    localStorage.setItem(
      'tabiki:saved-map:' + trip,
      JSON.stringify({
        trip,
        cache,
        persistent: true,
        tiles: ['0/0/0'],
        lengths: [3],
        maxZoom: 14,
        overviewZoom: 0,
        stops: [],
        styleVersion: 1,
        version: '20261220_080001_pt',
        storageBytes: 3,
        downloadBytes: 3,
        metadataBytes: null,
        savedAt: '2026-12-27T09:00:00Z',
      }),
    )
  })
  await fillPhone(page, 'INSERT ON bookings')
  await page.getByRole('button', { name: 'Save booking' }).tap()
  const dialog = page.getByRole('dialog', { name: 'This phone is full' })
  await dialog.getByRole('button', { name: 'Remove a saved map' }).tap()
  await expect(dialog).toContainText('Portugal Sample · Sun 27 Dec 2026')
  await page.screenshot({ path: info.outputPath('remove-map.png') })
  const saved = () =>
    page.evaluate(() =>
      caches
        .keys()
        .then((keys) => keys.filter((key) => key.startsWith('tabiki-map-'))),
    )
  expect(await saved()).toHaveLength(1)
  await dialog.getByRole('button', { name: 'Remove map' }).tap()
  const result = page.getByRole('dialog', { name: 'Saved map' })
  await expect(result).toContainText('Map removed')
  expect(await saved()).toHaveLength(0)
  expect(await sql(page, 'SELECT name FROM trips')).toEqual([
    { name: 'Portugal Sample' },
  ])
  await result.getByRole('button', { name: 'Back' }).tap()
  await expect(name).toHaveValue('Lisbon walking tour')
  expect(
    await sql(
      page,
      "SELECT name FROM bookings WHERE name = 'Lisbon walking tour'",
    ),
  ).toEqual([])
})

test('opens a trip without a warning when nobody changed it', async ({
  page,
}) => {
  // WebKit needs up to ten seconds to compute the 31 lines of the sample trip.
  test.setTimeout(90_000)
  const SLOW = { timeout: 30_000 }
  const notStored: string[] = []
  page.on('console', (message) => {
    if (message.text().includes('did not store a line')) {
      notStored.push(message.text())
    }
  })
  const lines = async () =>
    (await sql(page, 'SELECT id FROM routes ORDER BY id')).length
  const routesReady = () =>
    page.evaluate(() => {
      const root = document.querySelector('#app') as unknown as {
        __vue_app__?: {
          config: {
            globalProperties: {
              $pinia: {
                _s: Map<
                  string,
                  {
                    started: boolean
                    computing: boolean
                    pending: boolean
                    routes: unknown[]
                  }
                >
              }
            }
          }
        }
      } | null
      const layer =
        root?.__vue_app__?.config.globalProperties.$pinia._s.get('route-layer')
      return Boolean(
        layer?.started &&
        !layer.computing &&
        !layer.pending &&
        layer.routes.length === 31,
      )
    })
  await importSample(page)
  await expect.poll(lines, SLOW).toBe(31)

  // The link keeps the page, because the limit of the database ends with a reload.
  await page.getByRole('link', { name: 'Trips' }).first().tap()
  await expect(page).toHaveURL(/\/$/)
  await sql(page, 'DELETE FROM routes')
  await fillPhone(page, 'INSERT ON routes')
  await page.getByText('Portugal Sample').first().tap()
  await expect(page).toHaveURL(/\/trips\/portugal-sample/)

  // Wait for all 31 lines before checking logs, warnings and saved rows.
  await expect.poll(routesReady, SLOW).toBe(true)
  // One save holds many lines, so one refused save can stand for all 31.
  await expect.poll(() => notStored.length, SLOW).toBeGreaterThan(0)
  // A wrong warning would open after the refused save.
  await page.waitForTimeout(1_000)
  await expect(
    page.getByRole('dialog', { name: 'This phone is full' }),
  ).toHaveCount(0)
  expect(await lines()).toBe(0)
})
