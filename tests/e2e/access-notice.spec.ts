import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { restingCamera } from '@test/helpers/map-camera'
import { test, expect } from './fixtures'
import type { Map as MapLibreMap } from 'maplibre-gl'

const SAMPLE_DIR = 'tests/fixtures/portugal-sample'
const TRIP_PATH = '/trips/portugal-sample'
const VIEWPORT_KEY = 'trkip:map:viewport:portugal-sample'

function sampleZip(): Buffer {
  const files = Object.fromEntries(
    readdirSync(SAMPLE_DIR).map((name) => [
      name,
      strToU8(readFileSync(join(SAMPLE_DIR, name), 'utf8')),
    ]),
  )
  return Buffer.from(zipSync(files))
}

function savedPosition(page: Page): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), VIEWPORT_KEY)
}

async function importSample(page: Page): Promise<void> {
  await page.goto('/import')
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: sampleZip(),
  })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.waitForURL(`**${TRIP_PATH}`)
}

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
})

test.use({ hasTouch: true })

type Reading = {
  initial: number
  delay: number
  flight: boolean
  painted: boolean
}
for (const [width, height] of [
  [320, 568],
  [390, 664],
  [565, 900],
] as const) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(
      'a notice at ' + width + ' ' + colorScheme + ' with less motion',
      async ({ page, browserName }) => {
        test.skip(
          browserName !== 'chromium' &&
            (width !== 390 || colorScheme !== 'light'),
        )
        await page.setViewportSize({ width, height })
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
        const name = 'quiet-' + width + '-' + colorScheme
        await page.addInitScript(() => {
          const reading: Reading = {
            initial: 0,
            delay: 0,
            flight: false,
            painted: false,
          }
          Object.assign(window, { noticeReading: reading })
          const ready = new Promise<void>((resolve) => {
            const wait = () => {
              const root = document.querySelector('#app') as unknown as {
                __vue_app__?: {
                  config: {
                    globalProperties: {
                      $pinia: { _s: Map<string, { map: MapLibreMap | null }> }
                    }
                  }
                }
              } | null
              const map =
                root?.__vue_app__?.config.globalProperties.$pinia?._s.get(
                  'map-core',
                )?.map
              if (!map) {
                requestAnimationFrame(wait)
                return
              }
              reading.initial = map.getZoom()
              const start = performance.now()
              map.on('move', () => {
                if (map.isEasing()) reading.flight = true
              })
              requestAnimationFrame(() => {
                reading.delay = Math.round(performance.now() - start)
                resolve()
                map.once('idle', () => {
                  reading.painted = true
                })
              })
            }
            requestAnimationFrame(wait)
          })
          Object.defineProperty(navigator.serviceWorker, 'ready', {
            value: ready,
          })
        })
        await importSample(page)
        await expect(
          page.getByText('Tabiki now works without a signal.'),
        ).toBeVisible({ timeout: 20000 })
        const read = () =>
          page.evaluate(
            () =>
              (window as unknown as { noticeReading: Reading }).noticeReading,
          )
        await expect
          .poll(async () => (await read()).painted, { timeout: 18000 })
          .toBe(true)
        const camera = await restingCamera(page)
        const info = await read()
        const markers = page.getByTestId('destination-marker')
        await expect(markers).toHaveCount(2)
        const map = await page.locator('[data-map-canvas]').boundingBox()
        const margin = await page.locator('.map-margin').boundingBox()
        if (!map || !margin) throw Error('No map')
        const pins = await markers.evaluateAll((ms) =>
          ms.map((m) => m.getBoundingClientRect().y),
        )
        const above = Math.min(...pins) - map.y
        const below = margin.y - Math.max(...pins) - 16
        console.log(
          'QUIET562',
          name,
          info.initial.toFixed(4),
          camera.zoom.toFixed(4),
          info.delay,
          info.flight,
          above,
          below,
        )
        await page.screenshot({ path: 'pictures/' + name + '.png' })
        expect(info.flight).toBe(false)
        expect(await savedPosition(page)).toBeNull()
        expect(above).toBeGreaterThanOrEqual(0)
        expect(below).toBeGreaterThanOrEqual(0)
        if (width === 390 && colorScheme === 'light')
          expect(camera.zoom).toBeLessThan(info.initial)
      },
    )
  }
}
