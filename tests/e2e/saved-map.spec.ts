import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'

// Two synthetic lines in transportation and transportation_name.
const tile =
  'GmB4AQoOdHJhbnNwb3J0YXRpb24ogCASEBICAAAYAiIICQDUFgqAQAASEBICAAEYAiIICQC0KQqAQAAaBG5hbWUiEwoRQ2Fsw6dhZGEgZG8gRHVxdWUiCgoIzp/OtM+Mz4IaZXgBChN0cmFuc3BvcnRhdGlvbl9uYW1lKIAgEhASAgAAGAIiCAkA1BYKgEAAEhASAgABGAIiCAkAtCkKgEAAGgRuYW1lIhMKEUNhbMOnYWRhIGRvIER1cXVlIgoKCM6fzrTPjM+C'

test('draws the saved map, stop names and overview with the network off', async ({
  page,
  context,
}) => {
  test.setTimeout(60000)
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
  const requests: string[] = []
  await page.route('**/*', (route) => {
    if (route.request().isNavigationRequest())
      return route.fulfill({
        contentType: 'text/html',
        body: '<div id="app"></div>',
      })
    requests.push(route.request().url())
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
  await page.waitForFunction('fixture.ready()', undefined, { timeout: 10000 })
  const view = (lng: number, lat: number, zoom: number) =>
    page.evaluate<
      Awaited<ReturnType<typeof import('./saved-map-fixture').view>>
    >(`fixture.view(${lng},${lat},${zoom})`)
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
  expect(requests).toEqual([])
})
