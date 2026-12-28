import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import { tile } from './road-tile'
import { DARK_MAP } from '@/domains/map/services/map-theme'
import { oldAddresses } from '@test/helpers/old-addresses'

test('draws saved tiles offline and loads only missing detail online', async ({
  page,
  context,
}) => {
  test.setTimeout(100000)
  const bundle = await build({
    configFile: false,
    plugins: [vue()],
    logLevel: 'error',
    resolve: { alias: { '@': resolve('src') } },
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      minify: false,
      lib: {
        entry: 'tests/e2e/saved-map-fixture.ts',
        name: 'fixture',
        formats: ['iife'],
      },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  })
  if (!Array.isArray(bundle)) throw new Error('Missing map bundle')
  // Issue 488: the saved map also draws in a Chrome from before version 130.
  await oldAddresses(page)
  const requests: string[] = []
  let serveDetail = false
  const root = 'https://tiles.openfreemap.org/planet/20261220_080001_pt/'
  // WebKit also routes local blob workers through a catch-all handler.
  await page.route(/^https?:/, (route) => {
    if (route.request().isNavigationRequest())
      return route.fulfill({
        contentType: 'text/html',
        body: '<div id="app"></div>',
      })
    requests.push(route.request().url())
    if (serveDetail && route.request().url().startsWith(root)) {
      return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: Buffer.from(tile, 'base64'),
      })
    }
    return route.abort()
  })
  await page.goto('https://app.example/')
  for (const asset of bundle[0].output) {
    if (asset.type === 'asset' && asset.fileName.endsWith('.css'))
      await page.addStyleTag({ content: String(asset.source) })
  }
  await page.addStyleTag({
    content: '[data-map-canvas]{width:390px;height:800px}',
  })
  await page.addScriptTag({ content: bundle[0].output[0].code })
  expect(await page.evaluate(`fixture.seed('${tile}')`)).toBe(5)
  await context.setOffline(true)
  await page.evaluate('fixture.start()')
  await page.waitForFunction('fixture.ready()', undefined, { timeout: 30000 })
  expect(await page.evaluate('fixture.stopsInView()')).toBe(true)
  const view = (lng: number, lat: number, zoom: number) =>
    page.evaluate<
      Awaited<ReturnType<typeof import('./saved-map-fixture').view>>
    >(`fixture.view(${lng},${lat},${zoom})`)
  const water = () =>
    page.evaluate("fixture.paint('detail-water', 'fill-color')")
  const lightWater = await water()
  const routeIsBelowNames = () => page.evaluate('fixture.routeIsBelowNames()')
  expect(await routeIsBelowNames()).toBe(true)
  await page.evaluate("fixture.theme('dark')")
  await expect.poll(water).toBe(DARK_MAP.water)
  expect(
    await page.evaluate("fixture.paint('overview-place', 'text-color')"),
  ).toBe(DARK_MAP.label)
  expect(await routeIsBelowNames()).toBe(true)
  await page.evaluate("fixture.theme('light')")
  await expect.poll(water).toBe(lightWater)
  expect(await routeIsBelowNames()).toBe(true)
  const street = await view(-9.151611, 38.71123, 14)
  expect(street.fonts).toContain('Tabiki Sans')
  expect(street.names).toContain('Calçada do Duque')
  expect(street.names).toContain('Οδός')
  const airport = await view(-9.1342, 38.7742, 16)
  expect(airport.names).toContain('Lisbon Airport')
  for (const text of [
    'OpenFreeMap',
    'OpenMapTiles',
    'OpenStreetMap contributors',
  ]) {
    await expect(page.getByRole('link', { name: text })).toBeVisible()
  }
  const between = await view(-8.9, 40, 11)
  expect(between.overview).toBe('visible')
  expect(between.zoom).toMatchObject({ maxzoom: 5 })
  // The synthetic road crosses this coordinate in the zoom 5 overview.
  const crossing = await view(45, 25.57713, 8)
  expect(crossing.overview).toBe('visible')
  expect(crossing.roads).toBe(true)
  expect((await view(-9.1394, 38.7139, 16)).overview).toBe('none')
  const edge = () => view(-9.09668, 38.7139, 14)
  expect((await edge()).overview).toBe('visible')
  expect(requests).toEqual([])
  const keys = () =>
    page.evaluate(async () => {
      const names = await caches.keys()
      const cache = await caches.open(names[0])
      return (await cache.keys()).map((r) => r.url).sort()
    })
  const before = await keys()
  serveDetail = true
  await context.setOffline(false)
  await page.waitForFunction(() => navigator.onLine)
  const online = await edge()
  expect(online.overview).toBe('none')
  expect(online.names).toContain('Calçada do Duque')
  expect(requests.length).toBeGreaterThan(0)
  for (const request of requests) {
    expect(request).toMatch(
      /^https:\/\/tiles\.openfreemap\.org\/planet\/20261220_080001_pt\/14\/7778\/627[789]\.pbf$/,
    )
  }
  expect(await keys()).toEqual(before)
  requests.length = 0
  serveDetail = false
  expect((await view(-9.04, 38.7139, 14)).overview).toBe('visible')
  expect(requests.length).toBeGreaterThan(0)
  requests.length = 0
  await context.setOffline(true)
  expect((await edge()).overview).toBe('visible')
  expect(requests).toEqual([])
})
