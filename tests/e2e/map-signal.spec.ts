import type { Map as MapLibreMap } from 'maplibre-gl'
import { test, expect, type Page, type JSHandle } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'
import { tile } from './road-tile'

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
        json: { tiles: [root + 'streets/{z}/{x}/{y}.pbf'] },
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
        page.getByText('Your pins stay visible without a signal.'),
      ).toBeVisible()
      await context.setOffline(false)
      await expect(
        page.getByText('Your pins stay visible without a signal.'),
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
