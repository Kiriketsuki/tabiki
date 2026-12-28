import type { Map as MapLibreMap } from 'maplibre-gl'
import { test, expect, type Page, type JSHandle } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'
import { tile } from './road-tile'
import { DARK_MAP } from '@/domains/map/services/map-theme'

test.use({
  viewport: { width: 390, height: 664 },
  serviceWorkers: 'block',
  reducedMotion: 'reduce',
})

const root = 'https://tiles.openfreemap.org/'
const camera = {
  center: [-9.14, 38.71] as [number, number],
  zoom: 12,
  bearing: 7,
  pitch: 10,
}

async function open(
  page: Page,
  failure: 'tile' | 'style' | 'source' | 'sprite',
) {
  await stubNetwork(page)
  const requests = { styles: 0, tiles: 0, failed: 0 }
  const headers = { 'Access-Control-Allow-Origin': '*' }
  await page.route(root + '**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.startsWith('/streets/')) {
      requests.tiles++
      if (failure === 'tile' && requests.tiles === 1) {
        requests.failed++
        return route.abort()
      }
      return route.fulfill({ headers, body: Buffer.from(tile, 'base64') })
    }
    if (
      path.startsWith('/sprite') ||
      (path === '/source' && requests.styles === 1 && failure === 'source')
    ) {
      requests.failed++
      return route.abort()
    }
    if (path === '/source')
      return route.fulfill({
        headers,
        json: {
          tiles: [root + 'streets/{z}/{x}/{y}.pbf'],
          attribution:
            '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        },
      })
    requests.styles++
    if (failure === 'style' && requests.styles === 1) {
      requests.failed++
      return route.abort()
    }
    return route.fulfill({
      headers,
      json: {
        version: 8,
        sprite: failure === 'sprite' ? root + 'sprite' : undefined,
        sources: { streets: { type: 'vector', url: root + 'source' } },
        layers: [
          {
            id: 'roads',
            type: 'line',
            source: 'streets',
            'source-layer': 'transportation',
          },
          {
            id: 'names',
            type: 'symbol',
            source: 'streets',
            'source-layer': 'place',
          },
        ],
      },
    })
  })
  await importSample(page)
  return requests
}

// Only return a map once the app attaches it and finishes the initial fit.
function currentMap(page: Page, layer: string) {
  return page.waitForFunction(
    (id) => {
      const app = document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: {
            globalProperties: {
              $pinia: { _s: Map<string, { map: MapLibreMap | null }> }
            }
          }
        }
      }
      const map =
        app.__vue_app__.config.globalProperties.$pinia._s.get('map-core')?.map
      return map && !map.isMoving() && map.getLayer(id) ? map : null
    },
    layer,
    { timeout: 15000 },
  ) as Promise<JSHandle<MapLibreMap>>
}

test('the map credits stay in reach above the plan and on the trips page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await open(page, 'tile')
  const credits = page.locator('.maplibregl-ctrl-attrib')
  async function checkCredits() {
    await expect(
      credits.getByRole('link', { name: 'OpenStreetMap' }),
    ).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
    for (const name of ['OpenFreeMap', 'OpenMapTiles', 'OpenStreetMap']) {
      const link = credits.getByRole('link', { name })
      await expect(link).toBeInViewport({ ratio: 1 })
      await link.click({ trial: true })
    }
  }
  await checkCredits()
  await page.getByRole('slider').press('ArrowDown')
  await checkCredits()
  await page.goto('/')
  await checkCredits()
})

for (const failure of ['tile', 'sprite'] as const) {
  test(
    'keeps the live map after a failed ' + failure + ' and a loss of signal',
    async ({ page, context }) => {
      test.setTimeout(60000)
      const requests = await open(page, failure)
      const live = await currentMap(page, 'roads')
      expect(requests.failed).toBeGreaterThan(0)
      await expect
        .poll(() =>
          live.evaluate(
            (map) =>
              map.querySourceFeatures('streets', {
                sourceLayer: 'transportation',
              }).length,
          ),
        )
        .toBeGreaterThan(0)
      await live.evaluate((map, view) => {
        map.jumpTo(view)
      }, camera)
      await context.setOffline(true)
      await expect(
        page.getByText('Your stops stay on the map without a signal.'),
      ).toBeVisible()
      await context.setOffline(false)
      await expect(
        page.getByText('Your stops stay on the map without a signal.'),
      ).toHaveCount(0)
      expect(await live.evaluate((map) => map.getCanvas().isConnected)).toBe(
        true,
      )
      expect(await live.evaluate((map) => map.getZoom())).toBe(camera.zoom)
      expect(requests.styles).toBe(1)
    },
  )
}

for (const failure of ['style', 'source'] as const) {
  test(
    'returns from paper at the same position after a failed ' + failure,
    async ({ page, context }) => {
      test.setTimeout(60000)
      const requests = await open(page, failure)
      const paper = await currentMap(page, 'paper')
      await expect(page.locator('.maplibregl-ctrl-attrib')).toHaveCount(0)
      await expect(page.getByTestId('destination-marker').first()).toBeVisible()
      await context.setOffline(true)
      await page.waitForFunction(() => !navigator.onLine)
      await paper.evaluate((map, view) => {
        map.jumpTo(view)
      }, camera)
      await context.setOffline(false)
      const live = await currentMap(page, 'roads')
      const view = await live.evaluate((map) => ({
        center: map.getCenter().toArray(),
        zoom: map.getZoom(),
        bearing: map.getBearing(),
        pitch: map.getPitch(),
      }))
      expect(view.center[0]).toBeCloseTo(camera.center[0])
      expect(view.center[1]).toBeCloseTo(camera.center[1])
      expect(view.zoom).toBeCloseTo(camera.zoom)
      expect(view.bearing).toBeCloseTo(camera.bearing)
      expect(view.pitch).toBeCloseTo(camera.pitch)
      expect(requests.styles).toBe(2)
    },
  )
}

/** Mean brightness, 0 to 255, of a patch of the screen on the map. */
async function brightness(page: Page): Promise<number> {
  const shot = await page.screenshot({
    clip: { x: 320, y: 150, width: 20, height: 20 },
  })
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const context = document.createElement('canvas').getContext('2d')!
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, 20, 20).data
    let sum = 0
    for (let at = 0; at < pixels.length; at += 4)
      sum += (pixels[at] + pixels[at + 1] + pixels[at + 2]) / 3
    return sum / (pixels.length / 4)
  }, shot.toString('base64'))
}

const view = (map: JSHandle<MapLibreMap>) =>
  map.evaluate((value) => ({
    center: value.getCenter().toArray(),
    zoom: value.getZoom(),
    connected: value.getCanvas().isConnected,
  }))

test('a theme change repaints the live map in place', async ({ page }) => {
  test.setTimeout(60000)
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, 'tile')
  const live = await currentMap(page, 'roads')
  await live.evaluate((map, to) => {
    map.jumpTo(to)
  }, camera)
  const before = await view(live)
  const roads = () =>
    live.evaluate((map) => map.getPaintProperty('roads', 'line-color'))

  // The names of the map print over the route in both editions.
  const order = () =>
    live.evaluate((map) =>
      map
        .getStyle()
        .layers.map(({ id }) => id.replace(/^trkip-route.*/, 'route'))
        .filter((id) => ['roads', 'route', 'names'].includes(id))
        .filter((id, at, all) => id !== all[at - 1]),
    )
  expect(await order()).toEqual(['roads', 'route', 'names'])

  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(roads).toBe(DARK_MAP.road)
  expect(await view(live)).toEqual(before)
  expect(await order()).toEqual(['roads', 'route', 'names'])

  await page.emulateMedia({ colorScheme: 'light' })
  await expect.poll(roads).toBeUndefined()
})

test('the paper map is dark in the dark theme, and so is the live map after it', async ({
  page,
  context,
}) => {
  test.setTimeout(60000)
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, 'style')
  const paper = await currentMap(page, 'paper')
  await context.setOffline(true)
  await page.waitForFunction(() => !navigator.onLine)
  await expect.poll(() => brightness(page)).toBeGreaterThan(180)

  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(() => brightness(page)).toBeLessThan(80)
  expect((await view(paper)).connected).toBe(true)

  await context.setOffline(false)
  const live = await currentMap(page, 'roads')
  await expect
    .poll(() =>
      live.evaluate((map) => map.getPaintProperty('roads', 'line-color')),
    )
    .toBe(DARK_MAP.road)
})
