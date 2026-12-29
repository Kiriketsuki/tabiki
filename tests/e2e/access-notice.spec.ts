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
  load: number
  delay: number
  flight: boolean
  painted: boolean
}
async function listen(
  page: Page,
  when: 'slow' | 'late' | 'drag' | 'zoom' | 'measure',
) {
  if (when === 'slow')
    await page.route('https://tiles.openfreemap.org/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      await route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
    })
  await page.addInitScript((when) => {
    const reading: Reading = {
      initial: 0,
      load: 0,
      delay: 0,
      flight: false,
      painted: false,
    }
    Object.assign(window, { noticeReading: reading })
    let made = 0
    const canvas = new MutationObserver(() => {
      if (document.querySelector('[data-map-canvas] canvas')) {
        made = performance.now()
        canvas.disconnect()
      }
    })
    canvas.observe(document, { childList: true, subtree: true })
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
        reading.load = Math.round(start - made)
        map.on('move', () => {
          if (map.isEasing()) reading.flight = true
        })
        const tell = () => {
          reading.delay = Math.round(performance.now() - start)
          resolve()
          void map.once('idle', () => {
            reading.painted = true
          })
        }
        if (when === 'slow') requestAnimationFrame(tell)
        else if (when === 'late') setTimeout(tell, 1000)
        else if (when === 'drag') void map.once('dragstart', tell)
        else if (when === 'zoom') void map.once('zoomstart', tell)
        else Object.assign(window, { tellNotice: tell })
      }
      requestAnimationFrame(wait)
    })
    Object.defineProperty(navigator.serviceWorker, 'ready', {
      value: ready,
    })
  }, when)
}
for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  for (const [width, height] of [
    [320, 568],
    [390, 664],
    [565, 900],
    [1280, 800],
  ] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(
        'a notice at ' + width + ' ' + colorScheme + ' ' + reducedMotion,
        async ({ page, browserName }) => {
          test.skip(
            browserName === 'webkit' &&
              (width !== 390 || colorScheme !== 'light'),
          )
          await page.setViewportSize({ width, height })
          await page.emulateMedia({ colorScheme, reducedMotion })
          const name =
            (reducedMotion === 'reduce' ? 'quiet-' : 'still-') +
            width +
            '-' +
            colorScheme
          await listen(page, width === 390 ? 'slow' : 'late')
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
          console.log('LOAD562', name, info.load, info.delay)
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
          expect(camera.zoom).toBeLessThan(info.initial)
          expect(width === 390 ? info.load : info.delay).toBeGreaterThan(800)
        },
      )
    }
  }
  for (const move of ['drag', 'zoom'] as const) {
    test('notice during ' + move + ' ' + reducedMotion, async ({ page }) => {
      await page.setViewportSize(
        move === 'drag'
          ? { width: 390, height: 664 }
          : { width: 1280, height: 1400 },
      )
      await page.emulateMedia({ reducedMotion })
      await listen(page, move)
      await importSample(page)
      const first = await restingCamera(page)
      if (move === 'drag') await dragMap(page)
      else {
        await page.getByTestId('map-layer-control-pill').click()
        await page.getByTestId('map-layer-control-zoom-in').click()
      }
      await expect(
        page.getByText('Tabiki now works without a signal.'),
      ).toBeVisible({ timeout: 20000 })
      const chosen = await restingCamera(page)
      const text = await savedPosition(page)
      if (!text) throw Error('no saved view')
      const saved = JSON.parse(text) as { center: number[]; zoom: number }
      console.log(
        'CHOICE562',
        move,
        reducedMotion,
        first.lng,
        chosen.lng,
        saved.center[0],
        first.zoom,
        chosen.zoom,
        saved.zoom,
      )
      if (move === 'drag')
        expect(Math.abs(chosen.lng - first.lng)).toBeGreaterThan(0.1)
      else expect(chosen.zoom - first.zoom).toBeCloseTo(1, 3)
      expect(saved.center[0]).toBeCloseTo(chosen.lng, 4)
      expect(saved.center[1]).toBeCloseTo(chosen.lat, 4)
      expect(saved.zoom).toBeCloseTo(chosen.zoom, 4)
    })
  }
  test(
    'an extra line in the credits before the notice ' + reducedMotion,
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 664 })
      await page.emulateMedia({ reducedMotion })
      await listen(page, 'measure')
      await importSample(page)
      const margin = page.locator('.map-margin')
      const first = await restingCamera(page)
      const height = await margin.evaluate(
        (node) => node.getBoundingClientRect().height,
      )
      const top = () =>
        margin.evaluate((node) => node.getBoundingClientRect().y)
      const y = await top()
      await margin.evaluate((node, px) => {
        node.style.minHeight = px + 'px'
      }, height + 48)
      await expect.poll(top).toBeLessThan(y)
      const added = await restingCamera(page)
      await margin.evaluate((node) => node.style.removeProperty('min-height'))
      await expect.poll(top).toBe(y)
      const back = await restingCamera(page)
      await page.evaluate(() =>
        (window as unknown as { tellNotice: () => void }).tellNotice(),
      )
      await expect(
        page.getByText('Tabiki now works without a signal.'),
      ).toBeVisible()
      const end = await restingCamera(page)
      console.log(
        'SPACE562',
        reducedMotion,
        first.zoom,
        added.zoom,
        back.zoom,
        end.zoom,
      )
      expect(added.zoom).toBeLessThan(first.zoom)
      expect(back.zoom).toBeCloseTo(first.zoom, 4)
      expect(end.zoom).toBeLessThan(back.zoom)
      expect(await savedPosition(page)).toBeNull()
    },
  )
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
