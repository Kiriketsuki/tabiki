import { writeFileSync } from 'node:fs'
import { expect } from '@playwright/test'
import { importSample, stubNetwork } from '../helpers/real-database'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { FinishedSpan, TracePage } from './browser'
import { test } from './fixture'

test(
  'one trace follows the sample to flight mode',
  { tag: '@sample' },
  async ({ page, browserName, recording }, info) => {
    await stubNetwork(page)
    // WebKit can bypass page routes when the offline worker takes over.
    // Keep the worker and direct both requests for each tile to the local server.
    const tile = info.outputPath('sample.pbf')
    writeFileSync(tile, new Uint8Array([26, 0]))
    recording.site.site.set('/sample.pbf', tile)
    await page.addInitScript(() => {
      const read = window.fetch.bind(window)
      let request = 0
      window.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input)
        const root = 'https://tiles.openfreemap.org/'
        if (url === root + 'planet')
          return Response.json({
            tiles: [root + 'planet/20261220_080001_pt/{z}/{x}/{y}.pbf'],
          })
        if (url.startsWith(root + 'planet/'))
          return read('/sample.pbf?' + ++request, init)
        if (url.startsWith(root))
          return Response.json({ version: 8, sources: {}, layers: [] })
        return read(input, init)
      }
    })
    await importSample(page)
    const finished = () =>
      page.evaluate(() => (window as TracePage).finishedSpans)
    await expect
      .poll(async () => (await finished()).some((s) => s.name === 'map.ready'))
      .toBe(true)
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
    const saved = await page.evaluate(async () => {
      const name = (await caches.keys()).find((s) =>
        s.startsWith('tabiki-map-'),
      )
      if (!name) return 0
      return (await (await caches.open(name)).keys()).length
    })
    expect(saved).toBeGreaterThan(0)
    const requests = recording.site.asked.filter((url) => url === '/sample.pbf')
    expect(requests.length).toBe(2 * saved)
    await page.screenshot({ path: `pictures/flight-${browserName}.png` })
    // The import saves once, and the 31 computed routes save together in one batch.
    await expect
      .poll(
        async () => {
          const counts: Record<string, number> = {}
          for (const { name } of await finished())
            counts[name] = (counts[name] ?? 0) + 1
          return counts
        },
        { timeout: 30_000 },
      )
      .toEqual({
        start: 1,
        'database.open': 1,
        import: 1,
        save: 2,
        'map.ready': 2,
        'flight.ready': 1,
      })
    const key = ({ name, spanId }: FinishedSpan) => name + '/' + spanId
    await expect
      .poll(() => recording.read().map(key).sort())
      .toEqual((await finished()).map(key).sort())
    for (const span of recording.read()) {
      expect(span.traceId).toBe(recording.id)
      expect(span.parentSpanId).toBe(recording.parent)
      expect(span.error).toBe(false)
      expect(span.ms).toBeGreaterThanOrEqual(0)
    }
    // Check outside timing that the single batch persisted all 31 current routes.
    const savedRoutes = await page.evaluate(async () => {
      const root = document.querySelector('#app') as HTMLElement & {
        __vue_app__: { _context: { provides: Record<symbol, ISqliteAdapter> } }
      }
      const provided = root.__vue_app__._context.provides
      const dbKey = Object.getOwnPropertySymbols(provided).find(
        (s) => s.description === 'db',
      )
      if (!dbKey) throw new Error('Missing database')
      const [row] = await provided[dbKey].execute(
        'SELECT COUNT(*) AS count FROM routes WHERE stale = 0',
      )
      return Number(row?.['count'] ?? 0)
    })
    expect(savedRoutes).toBe(31)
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
