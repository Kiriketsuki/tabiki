import { expect } from '@playwright/test'
import { importSample, stubNetwork } from '../helpers/real-database'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { test } from './fixture'

test(
  'one trace follows the sample to flight mode',
  { tag: '@sample' },
  async ({ page, browserName, recording }) => {
    await stubNetwork(page)
    const planet = 'https://tiles.openfreemap.org/planet'
    await page.route(`${planet}**`, (route) => {
      const headers = { 'Access-Control-Allow-Origin': '*' }
      if (route.request().url() === planet)
        return route.fulfill({
          headers,
          json: { tiles: [planet + '/20261220_080001_pt/{z}/{x}/{y}.pbf'] },
        })
      if (route.request().method() === 'HEAD')
        return route.fulfill({ headers: { ...headers, 'Content-Length': '2' } })
      return route.fulfill({ headers, body: Buffer.from([26, 0]) })
    })
    await importSample(page)
    await page.getByTestId('map-layer-control-pill').click()
    await page
      .getByTestId('map-layer-control')
      .getByRole('button', { name: 'Save map' })
      .click()
    const panel = page.getByRole('dialog', { name: 'Map without a signal' })
    await panel.getByRole('button', { name: 'Save map', exact: true }).click()
    await expect(panel).toContainText('Ready for flight mode', {
      timeout: 90_000,
    })
    await page.screenshot({ path: `pictures/flight-${browserName}.png` })
    await expect
      .poll(() => [...new Set(recording.read().map((s) => s.name))].sort())
      .toEqual([
        'database.open',
        'flight.ready',
        'import',
        'map.ready',
        'save',
        'start',
      ])
    for (const span of recording.read()) {
      expect(span.traceId).toBe(recording.id)
      expect(span.parentSpanId).toBe(recording.parent)
      expect(span.error).toBe(false)
      expect(span.ms).toBeGreaterThanOrEqual(0)
    }
  },
)

test('a failed write and a missing page send only fixed error names', async ({
  page,
  recording,
}) => {
  await stubNetwork(page)
  recording.site.isMissing = (path) => path.startsWith('/assets/ImportView')
  await page.goto('/')
  await expect(
    page.getByRole('button', { name: 'New trip or import' }),
  ).toBeVisible()
  await page.evaluate(async () => {
    const root = document.querySelector('#app') as HTMLElement & {
      __vue_app__: { _context: { provides: Record<symbol, ISqliteAdapter> } }
    }
    const provided = root.__vue_app__._context.provides
    const key = Object.getOwnPropertySymbols(provided).find(
      (s) => s.description === 'db',
    )
    if (!key) throw new Error('Missing database')
    await provided[key]
      .executeBatch([{ sql: 'INSERT INTO absent VALUES (1)' }])
      .catch(() => {})
  })
  await expect
    .poll(() => recording.read().some((s) => s.name === 'save' && s.error))
    .toBe(true)
  await page.getByRole('button', { name: 'New trip or import' }).click()
  await page.getByRole('button', { name: 'Import a trip' }).click()
  await expect
    .poll(() =>
      recording.read().some((s) => s.name === 'page.missing' && s.error),
    )
    .toBe(true)
})
