/**
 * Issue 53: the map of a trip opens on its stops, and only a move by the person
 * saves a position. The seeded database cannot import a trip, so the tests that
 * import the sample use `page` with the real database.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { restingCamera } from '@test/helpers/map-camera'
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

async function expectPortugal(page: Page): Promise<number> {
  const camera = await restingCamera(page)
  expect(camera.lng).toBeGreaterThan(PORTUGAL.west)
  expect(camera.lng).toBeLessThan(PORTUGAL.east)
  expect(camera.lat).toBeGreaterThan(PORTUGAL.south)
  expect(camera.lat).toBeLessThan(PORTUGAL.north)
  expect(camera.zoom).toBeGreaterThan(4)
  return camera.zoom
}

/** The margin of the map is above the trip sheet, so stops above it are above both. */
async function expectStopsInView(page: Page): Promise<void> {
  const map = await page.locator('[data-map-canvas]').boundingBox()
  const margin = await page.locator('.map-margin').boundingBox()
  if (!map || !margin) throw new Error('The map or its margin has no size')
  const markers = page.getByTestId('destination-marker')
  await expect(markers).toHaveCount(2)
  for (const marker of await markers.all()) {
    const box = await marker.boundingBox()
    if (!box) throw new Error('A stop has no size')
    expect(box.x).toBeGreaterThanOrEqual(map.x)
    expect(box.x + box.width).toBeLessThanOrEqual(map.x + map.width)
    expect(box.y).toBeGreaterThanOrEqual(map.y)
    expect(box.y + box.height).toBeLessThanOrEqual(margin.y)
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
      // The first notice can arrive between the camera check and ArrowDown.
      // Give the notice its own turn so we can check both changes of height.
      await page.addInitScript(() => {
        const ready = new Promise<void>((resolve) => {
          window.addEventListener('copy-ready', () => resolve(), { once: true })
        })
        Object.defineProperty(navigator.serviceWorker, 'ready', {
          value: ready,
        })
      })
      await importSample(page)
      const beforeNotice = await expectPortugal(page)
      await page.evaluate(() => window.dispatchEvent(new Event('copy-ready')))
      await expect(
        page.getByText('Tabiki now works without a signal.'),
      ).toBeVisible()
      const afterNotice = await expectPortugal(page)
      expect(afterNotice).toBeLessThan(beforeNotice)
      await expectStopsInView(page)

      const handle = page.getByRole('slider', {
        name: 'Drag to change the height',
      })
      const level = async () =>
        Number(await handle.getAttribute('aria-valuenow'))
      const previous = await level()
      await handle.press('ArrowDown')
      await expect.poll(level).toBeLessThan(previous)
      expect((await restingCamera(page)).zoom).toBeCloseTo(afterNotice, 4)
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

/** A made-up style that asks for real tile addresses. */
async function recordTiles(page: Page): Promise<string[]> {
  const root = 'https://tiles.openfreemap.org/'
  const headers = { 'Access-Control-Allow-Origin': '*' }
  const asked: string[] = []
  await page.route(`${root}**`, (route) => {
    const url = route.request().url()
    if (url.endsWith('.pbf')) {
      asked.push(url.slice(root.length + 'streets/'.length, -'.pbf'.length))
      return route.fulfill({ status: 204, headers })
    }
    return route.fulfill({
      headers,
      json: {
        version: 8,
        sources: {
          streets: {
            type: 'vector',
            tiles: [`${root}streets/{z}/{x}/{y}.pbf`],
          },
        },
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
  return asked
}

/** The west and the east edge of a tile, in degrees. */
function edgesOf(tile: string): [number, number] {
  const [zoom = 0, x = 0] = tile.split('/').map(Number)
  const width = 360 / 2 ** zoom
  return [x * width - 180, (x + 1) * width - 180]
}

test.describe('Issue 281: the first view of a trip', () => {
  test.use({
    viewport: { width: 390, height: 664 },
    // In WebKit, the service worker gets the real map past the made-up one.
    serviceWorkers: 'block',
  })

  for (const from of ['its stops', 'the position that the person chose']) {
    test(`starts at ${from}, and loads no tile of another continent`, async ({
      page,
    }) => {
      await importSample(page)
      await restingCamera(page)
      if (from !== 'its stops') {
        await dragMap(page)
        await expect.poll(() => savedPosition(page)).not.toBeNull()
      }
      const before = await restingCamera(page)

      // A flight of three seconds would show its start.
      await page.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          document.documentElement.style.setProperty(
            '--motion-camera-travel',
            '3s',
          )
        })
      })
      const asked = await recordTiles(page)
      await page.reload()
      await page.getByTestId('destination-marker').first().waitFor()
      const after = await restingCamera(page)
      expect(after.lng).toBeCloseTo(before.lng, 1)
      expect(after.lat).toBeCloseTo(before.lat, 1)
      expect(after.zoom).toBeCloseTo(before.zoom, 1)
      await expect.poll(() => asked.length).toBeGreaterThan(0)

      const far = asked.filter((tile) => {
        const [west, east] = edgesOf(tile)
        return east < PORTUGAL.west - 15 || west > PORTUGAL.east + 15
      })
      expect(far).toEqual([])
    })
  }
})

test('the compass and the zoom buttons save a position', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 })
  await importSample(page)
  await restingCamera(page)

  // The arrow shows only on a turned map. The turn saves a position too.
  const north = page.getByTitle('Turn the map to north')
  await expect(north).toBeHidden()
  await page.locator('.maplibregl-canvas').focus()
  await page.keyboard.press('Shift+ArrowRight')
  await restingCamera(page)
  await page.evaluate((key) => localStorage.removeItem(key), VIEWPORT_KEY)
  await north.click()
  await expect.poll(() => savedPosition(page)).not.toBeNull()

  await page.evaluate((key) => localStorage.removeItem(key), VIEWPORT_KEY)
  await page.getByTestId('map-layer-control-pill').click()
  await page.getByTestId('map-layer-control-zoom-in').click()
  await expect.poll(() => savedPosition(page)).not.toBeNull()
})

test('the trips page still shows all trips', async ({ seededPage }) => {
  await seededPage.setViewportSize({ width: 1280, height: 720 })
  await seededPage.goto('/')
  await restingCamera(seededPage)
  for (const name of ['Japan 2026', 'London 2025', 'California 2027']) {
    await expect(
      seededPage.getByRole('button', { name: `${name} on the map` }),
    ).toBeInViewport()
  }
})

for (const [width, height, day, label] of [
  [320, 568, '2026-03-20', 'Next'],
  [390, 664, '2026-04-05', 'Today'],
  [565, 1030, '2026-03-20', 'Next'],
] as const) {
  test.describe(`Trips map at ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true })

    test('a finger reaches the first trip among distant places', async ({
      seededPage: page,
    }) => {
      await page.clock.setFixedTime(new Date(day + 'T12:00:00Z'))
      await page.goto('/')
      await restingCamera(page)
      const pin = page.getByRole('button', { name: 'Japan 2026 on the map' })
      const first = page.locator('[data-trip-id]').first()
      await expect(first).toHaveAttribute('data-trip-id', 'japan-2026')
      await expect(first.getByText(label, { exact: true })).toBeVisible()
      await expect(first).toBeInViewport({ ratio: 1 })
      for (const name of ['London 2025', 'California 2027']) {
        await expect(
          page.getByRole('button', { name: name + ' on the map' }),
        ).toBeInViewport({ ratio: 1 })
      }
      // Read the screen before tapping. A locator tap could scroll a hidden pin into view.
      await expect(pin).toBeInViewport({ ratio: 1 })
      const point = await pin.evaluate((button) => {
        const box = button.getBoundingClientRect()
        const x = box.left + box.width / 2
        const y = box.top + box.height / 2
        return { x, y, clear: button.contains(document.elementFromPoint(x, y)) }
      })
      expect(point.clear).toBe(true)
      await page.touchscreen.tap(point.x, point.y)
      await expect(first).toHaveClass(/field-journal__row--active/)
      await expect(first).toBeInViewport({ ratio: 1 })
      await first.getByRole('button').tap()
      await expect(page).toHaveURL(/\/trips\/japan-2026$/)
    })
  })
}
