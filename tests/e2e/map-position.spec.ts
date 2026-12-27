/**
 * Issue 53: the map of a trip opens on its stops, and only a move by the person
 * saves a position. The seeded database cannot import a trip, so the tests that
 * import the sample use `page` with the real database.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { test, expect } from './fixtures'

const SAMPLE_DIR = 'tests/fixtures/portugal-sample'
const TRIP_PATH = '/trips/portugal-sample'
const VIEWPORT_KEY = 'trkip:map:viewport:portugal-sample'
const START_POSITION = {
  center: [103.8198, 1.3521],
  zoom: 2.2,
  bearing: 0,
  pitch: 0,
}
// The trip fits beside its banner, so the centre may lie west of the coast.
const PORTUGAL = { west: -13, south: 36.9, east: -6.1, north: 42.2 }
const SCREENS = [
  { name: 'phone', viewport: { width: 390, height: 664 } },
  { name: 'wide screen', viewport: { width: 1280, height: 800 } },
] as const

interface Camera {
  readonly lng: number
  readonly lat: number
  readonly zoom: number
}

function sampleZip(): Buffer {
  const files = Object.fromEntries(
    readdirSync(SAMPLE_DIR).map((name) => [
      name,
      strToU8(readFileSync(join(SAMPLE_DIR, name), 'utf8')),
    ]),
  )
  return Buffer.from(zipSync(files))
}

/** The app keeps its map in a Pinia store. A camera that moves gives null. */
function readCamera(page: Page): Promise<Camera | null> {
  return page.evaluate(() => {
    const root = document.querySelector('#app') as unknown as {
      __vue_app__?: {
        config: {
          globalProperties: {
            $pinia: {
              _s: Map<string, { map: import('maplibre-gl').Map | null }>
            }
          }
        }
      }
    } | null
    const pinia = root?.__vue_app__?.config.globalProperties.$pinia
    const map = pinia?._s.get('map-core')?.map
    if (!map || map.isMoving()) return null
    const { lng, lat } = map.getCenter()
    return { lng, lat, zoom: map.getZoom() }
  })
}

/** A second read after a short time proves that no other flight starts. */
async function restingCamera(page: Page): Promise<Camera> {
  let camera: Camera | null = null
  await expect(async () => {
    camera = await readCamera(page)
    expect(camera).not.toBeNull()
    await page.waitForTimeout(300)
    expect(await readCamera(page)).toEqual(camera)
  }).toPass({ timeout: 10_000 })
  return camera!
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

async function expectPortugal(page: Page): Promise<void> {
  const camera = await restingCamera(page)
  expect(camera.lng).toBeGreaterThan(PORTUGAL.west)
  expect(camera.lng).toBeLessThan(PORTUGAL.east)
  expect(camera.lat).toBeGreaterThan(PORTUGAL.south)
  expect(camera.lat).toBeLessThan(PORTUGAL.north)
  expect(camera.zoom).toBeGreaterThan(4)
}

/** The day filter is above the trip sheet, so stops above it are above both. */
async function expectStopsInView(page: Page): Promise<void> {
  const map = await page.locator('[data-map-canvas]').boundingBox()
  const filter = await page
    .getByRole('toolbar', { name: 'Show the stops of one day' })
    .boundingBox()
  if (!map || !filter) throw new Error('The map or the day filter has no size')
  const markers = page.getByTestId('destination-marker')
  await expect(markers).toHaveCount(2)
  for (const marker of await markers.all()) {
    const box = await marker.boundingBox()
    if (!box) throw new Error('A stop has no size')
    expect(box.x).toBeGreaterThanOrEqual(map.x)
    expect(box.x + box.width).toBeLessThanOrEqual(map.x + map.width)
    expect(box.y).toBeGreaterThanOrEqual(map.y)
    expect(box.y + box.height).toBeLessThanOrEqual(filter.y)
  }
}

/** One finger drags the map, as on a phone. Only Chromium has this gesture. */
async function dragMap(page: Page): Promise<void> {
  const map = await page.locator('[data-map-canvas]').boundingBox()
  if (!map) throw new Error('The map has no size')
  const x = map.x + map.width * 0.3
  const y = map.y + map.height * 0.25
  if (page.context().browser()?.browserType().name() !== 'chromium') {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 60, y, { steps: 6 })
    await page.mouse.up()
    return
  }
  const session = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove', moved: number) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: [{ x: x + moved, y }],
    })
  await touch('touchStart', 0)
  for (let moved = 10; moved <= 60; moved += 10) {
    await touch('touchMove', moved)
    await page.waitForTimeout(20)
  }
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  })
  await session.detach()
}

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
})

for (const { name, viewport } of SCREENS) {
  test.describe(`Map position on a ${name}`, () => {
    test.use({ viewport, hasTouch: true })

    test('a new trip opens on its stops, also after a reload', async ({
      page,
    }) => {
      await importSample(page)
      await expectPortugal(page)
      await expectStopsInView(page)

      await page.reload()
      await expectPortugal(page)
      await expectStopsInView(page)
      expect(await savedPosition(page)).toBeNull()
    })

    test('a saved start position counts as no position', async ({ page }) => {
      await importSample(page)
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
        VIEWPORT_KEY,
        JSON.stringify(START_POSITION),
      ] as const)
      await page.reload()
      await expectPortugal(page)
    })

    test('a resize and a new sheet height save nothing', async ({ page }) => {
      await importSample(page)
      await expectPortugal(page)

      await page
        .getByRole('slider', { name: 'Drag to change the height' })
        .press('ArrowDown')
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height - 60,
      })
      await expectPortugal(page)
      expect(await savedPosition(page)).toBeNull()
    })

    test('a sheet that moves during the flight does not stop it', async ({
      page,
    }) => {
      await importSample(page)
      await expectPortugal(page)
      await page.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          document.documentElement.style.setProperty(
            '--motion-camera-travel',
            '3s',
          )
        })
      })
      await page.reload()
      await page.getByTestId('destination-marker').first().waitFor()
      await page
        .getByRole('slider', { name: 'Drag to change the height' })
        .press('ArrowDown')
      await expectPortugal(page)
      await expectStopsInView(page)
    })

    test('a position that the person chose comes back', async ({ page }) => {
      await importSample(page)
      const fitted = await restingCamera(page)
      await dragMap(page)
      const chosen = await restingCamera(page)
      expect(Math.abs(chosen.lng - fitted.lng)).toBeGreaterThan(0.1)

      await page.reload()
      const restored = await restingCamera(page)
      expect(restored.lng).toBeCloseTo(chosen.lng, 4)
      expect(restored.lat).toBeCloseTo(chosen.lat, 4)
      expect(restored.zoom).toBeCloseTo(chosen.zoom, 4)
    })
  })
}

test('the compass and the zoom buttons save a position', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 })
  await importSample(page)
  await restingCamera(page)

  await page.getByTitle('Turn the map to north').click()
  await expect.poll(() => savedPosition(page)).not.toBeNull()

  await page.evaluate((key) => localStorage.removeItem(key), VIEWPORT_KEY)
  await page.getByTestId('map-layer-control-pill').click()
  await page.getByTestId('map-layer-control-zoom-in').click()
  await expect.poll(() => savedPosition(page)).not.toBeNull()
})

test('the trips page still shows all trips', async ({ seededPage }) => {
  // On a phone, no pin is in view (issue 233). The new trips page changes this.
  await seededPage.setViewportSize({ width: 1280, height: 720 })
  await seededPage.goto('/')
  await restingCamera(seededPage)
  for (const name of ['Japan 2026', 'London 2025', 'California 2027']) {
    await expect(
      seededPage.getByRole('button', { name: `${name} on the map` }),
    ).toBeInViewport()
  }
})
