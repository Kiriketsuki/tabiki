import { test, expect, type Page, type JSHandle } from '@playwright/test'
import type { Map as LibreMap } from 'maplibre-gl'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { importSample } from '@test/helpers/real-database'
import { restingCamera } from '@test/helpers/map-camera'

// A one-time comparison of the old and new packages on the same map.
const trip = '/trips/portugal-sample'
const version = '20261220_080001_pt'
const root = 'https://tiles.openfreemap.org/'
const point: [number, number] = [-9.1394, 38.7139]
const planning = new Date('2027-04-27T12:00:00Z')
const travelling = new Date('2027-05-10T10:45:00Z')
test.use({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  colorScheme: 'light',
  locale: 'en-GB',
  timezoneId: 'Europe/Lisbon',
  hasTouch: true,
  isMobile: true,
  reducedMotion: 'reduce',
})
test.describe.configure({ retries: 0, timeout: 480_000 })

function measure() {
  const worker = readFileSync('dist/sw.js', 'utf8')
  const names = [...worker.matchAll(/url:\s*"([^"]+)"/g)].map(([, name]) => name)
  const sizes = [...new Set(names)].map((name) => ({
    name,
    bytes: gzipSync(readFileSync('dist/' + name)).length,
  }))
  const bytes = sizes.reduce((sum, file) => sum + file.bytes, 0)
  const packages = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
  const versions = Object.fromEntries(
    ['maplibre-gl', 'vue', 'vite', 'workbox-build'].map((name) => [
      name, packages['node_modules/' + name].version,
    ]),
  )
  console.log('First start', bytes, 'bytes', sizes.length, 'files', versions)
  writeFileSync('pictures/first-start.json', JSON.stringify({
    versions, node: process.version, bytes, sizes, worker: gzipSync(worker).length,
  }, null, 2))
  expect(bytes).toBeGreaterThan(0)
  expect.soft(bytes).toBeLessThan(1845000)
}

async function getMap(page: Page, source: string) {
  await restingCamera(page)
  return page.waitForFunction((source) => {
    const root = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: { globalProperties: { $pinia: { _s: Map<string, { map: LibreMap }> } } }
      }
    }
    const map = root.__vue_app__.config.globalProperties.$pinia._s.get('map-core')?.map
    return map && map.getSource(source) && map.loaded() ? map : null
  }, source, { timeout: 45_000 }) as Promise<JSHandle<LibreMap>>
}

test('compare the map and Today with a signal and from a saved area', async ({ page, context }) => {
  mkdirSync('pictures', { recursive: true })
  page.setDefaultTimeout(20_000)
  measure()
  const shots: unknown[] = []
  const errors: string[] = []
  const tiles = new Map<string, string>()
  let offline = false
  let workers = 0
  page.on('worker', () => workers++)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (response) => {
    const address = response.url()
    if (!address.startsWith(root) || response.request().method() !== 'GET') return
    if (![200, 204, 404].includes(response.status())) errors.push(address + ' ' + response.status())
    if (address.endsWith('.pbf') && response.status() === 200) {
      void response.body().then((body) => {
        tiles.set(address.slice(root.length), createHash('sha256').update(body).digest('hex'))
      }).catch(() => {})
    }
  })
  await context.route(/^https:/, async (route) => {
    const url = route.request().url()
    if (!url.startsWith(root)) return route.abort()
    if (offline) {
      errors.push('A map request without a signal: ' + url)
      return route.abort()
    }
    if (url === root + 'planet') {
      const response = await route.fetch({ maxRetries: 2 })
      const json = await response.json()
      json.tiles = [root + 'planet/' + version + '/{z}/{x}/{y}.pbf']
      return route.fulfill({ response, json })
    }
    return route.continue()
  })
  await page.clock.setFixedTime(planning)
  await importSample(page)
  const shot = async (name: string) => {
    await page.evaluate(() => document.fonts.ready.then(() => true))
    await page.waitForTimeout(550)
    const options = { animations: 'disabled' as const, caret: 'hide' as const }
    const a = await page.screenshot({ ...options, path: 'pictures/' + name + '.png' })
    await page.waitForTimeout(350)
    const b = await page.screenshot({ ...options, path: 'pictures/repeat/' + name + '.png' })
    console.log(name, a.length, 'bytes, steady:', a.equals(b))
    return a.equals(b)
  }
  const report = () => writeFileSync('pictures/measurements.json', JSON.stringify({
    version, shots, workers, errors, tiles: Object.fromEntries([...tiles].sort()),
  }, null, 2))
  try {
    for (const mode of ['online', 'saved']) {
      if (mode === 'saved') {
        await page.clock.setFixedTime(planning)
        await page.emulateMedia({ colorScheme: 'light' })
        await page.goto(trip)
        await getMap(page, 'openmaptiles')
        await page.getByRole('button', { name: 'Save the map for use without a signal' }).click()
        const panel = page.getByRole('dialog', { name: 'Map without a signal' })
        await panel.getByRole('button', { name: 'Save map', exact: true }).click()
        await expect(panel).toContainText('Map saved', { timeout: 150_000 })
        await panel.getByRole('button', { name: 'Close' }).click()
        await page.waitForFunction(() => !!navigator.serviceWorker.controller)
        const area = await page.evaluate(() => {
          const key = Object.keys(localStorage).find((name) => name.startsWith('tabiki:saved-map:'))
          const data = JSON.parse(localStorage.getItem(key!)!)
          return { count: data.tiles.length, version: data.version, bytes: data.storageBytes }
        })
        shots.push(area)
        expect(area.version).toBe(version)
        expect(area.bytes).toBeGreaterThan(1000000)
        offline = true
        await context.setOffline(true)
        await page.reload()
        await expect(page.getByText('No signal. You see your saved map.')).toBeVisible({ timeout: 30_000 })
      }
      const map = await getMap(page, offline ? 'detail' : 'openmaptiles')
      expect(await page.evaluate(() => navigator.onLine)).toBe(!offline)
      await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenFreeMap')
      await page.screenshot({ path: 'pictures/' + mode + '-open.png' })
      const slider = page.getByRole('slider')
      await expect(slider).toBeVisible()
      await slider.press('ArrowDown')
      await slider.blur()
      await restingCamera(page)
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme })
        await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme)
        for (const zoom of [6, 9, 12, 14, 16]) {
          const name = mode + '-' + colorScheme + '-z' + zoom
          const data = await map.evaluate(async (value, view) => {
            const ready = value.once('idle')
            value.jumpTo(view)
            await Promise.race([
              ready,
              new Promise((_, reject) => setTimeout(() => reject(new Error('The camera did not settle')), 35_000)),
            ])
            const rendered = value.queryRenderedFeatures()
            const atlas = rendered.filter((f) => ['openmaptiles', 'detail', 'overview'].includes(f.source))
            return {
              zoom: value.getZoom(), center: value.getCenter().toArray(), count: atlas.length,
              names: [...new Set(atlas.filter((f) => f.layer.type === 'symbol').map((f) => f.properties.name))].sort(),
              sources: [...new Set(atlas.map((f) => f.source))],
              loaded: value.areTilesLoaded(), paper: value.getPaintProperty('paper', 'background-color'),
            }
          }, { center: point, zoom, bearing: 0, pitch: 0 })
          const steady = await shot(name)
          shots.push({ name, ...data, steady })
          report()
          expect.soft(data.zoom).toBe(zoom)
          expect.soft(data.count).toBeGreaterThan(0)
          expect.soft(data.loaded).toBe(true)
        }
      }
      await page.clock.setFixedTime(travelling)
      await page.emulateMedia({ colorScheme: 'light' })
      await page.goto(trip + '/today')
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme })
        await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme)
        await expect(page.locator('.today-map__canvas--drawn')).toBeVisible({ timeout: 30_000 })
        const name = mode + '-' + colorScheme + '-today'
        shots.push({ name, steady: await shot(name) })
        report()
      }
    }
    expect(errors).toEqual([])
    expect(workers).toBeGreaterThan(0)
  } finally {
    report()
    await page.screenshot({ path: 'pictures/last.png' }).catch(() => {})
  }
})
