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

test.use({ hasTouch: true })

type When = 'open' | 'late' | 'dragstart' | 'dragend' | 'real' | 'before'
async function listen(page: Page, when: When, label: string) {
  page.on('console', (msg) => {
    if (msg.text().startsWith('READ562 ')) console.log(label + ' ' + msg.text())
  })
  await page.addInitScript((choice) => {
    let tell: () => void = () => undefined
    if (choice !== 'real') {
      const ready = new Promise<void>((resolve) => {
        tell = resolve
      })
      Object.defineProperty(navigator.serviceWorker, 'ready', { value: ready })
    }
    if (choice === 'before') tell()
    const watch = () => {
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
        requestAnimationFrame(watch)
        return
      }
      const start = performance.now()
      const note = (event: string, source = '-') => {
        const box = map.getContainer()
        const lng = map.getCenter().lng.toFixed(4)
        console.log(
          'READ562 ' +
            [
              Math.round(performance.now() - start),
              event,
              source,
              box.clientHeight,
              map.getCanvas().clientHeight,
              map.getPadding().bottom,
              map.getZoom().toFixed(3),
              lng,
              map.isMoving(),
              map.isEasing(),
              localStorage.getItem('trkip:map:viewport:portugal-sample')
                ? 'stored'
                : 'empty',
            ].join(' '),
        )
      }
      note('initial')
      for (const event of [
        'dragstart',
        'dragend',
        'resize',
        'movestart',
        'moveend',
        'zoomend',
        'idle',
      ] as const) {
        map.on(event, (e: object) => {
          const source =
            'originalEvent' in e && e.originalEvent instanceof Event
              ? e.originalEvent.type
              : '-'
          note(event, source)
          if (choice === event) tell()
        })
      }
      new ResizeObserver(() => note('box')).observe(map.getContainer())
      if (choice === 'open') requestAnimationFrame(() => tell())
      if (choice === 'late') setTimeout(() => tell(), 650)
    }
    requestAnimationFrame(watch)
  }, when)
}

const sizes = [
  [320, 568],
  [390, 664],
  [565, 900],
] as const
for (const [width, height] of sizes) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(
      'the first notice on ' + width + ' ' + colorScheme,
      async ({ page, browserName }) => {
        test.skip(
          browserName !== 'chromium' &&
            (width !== 390 || colorScheme !== 'light'),
        )
        const label = 'start-' + width + '-' + colorScheme
        await page.setViewportSize({ width, height })
        await page.emulateMedia({ colorScheme })
        await listen(page, 'open', label)
        await importSample(page)
        await expect(
          page.getByText('Tabiki now works without a signal.'),
        ).toBeVisible({ timeout: 20000 })
        await restingCamera(page)
        const markers = page.getByTestId('destination-marker')
        await expect(markers).toHaveCount(2)
        const map = await page.locator('[data-map-canvas]').boundingBox()
        const margin = await page.locator('.map-margin').boundingBox()
        if (!map || !margin) throw Error('No map')
        const places = await markers.evaluateAll((markers) =>
          markers.map((marker) => marker.getBoundingClientRect().y),
        )
        console.log(
          'PINS562',
          label,
          'space',
          margin.y - map.y,
          'above',
          Math.min(...places) - map.y,
        )
        await page.screenshot({ path: 'pictures/' + label + '.png' })
        expect(Math.min(...places)).toBeGreaterThanOrEqual(map.y)
        expect(Math.max(...places) + 16).toBeLessThanOrEqual(margin.y)
      },
    )
  }
}

for (const when of [
  'dragstart',
  'dragend',
  'real',
  'late',
  'before',
] as const) {
  test('a notice and a move at ' + when, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 })
    await listen(page, when, when)
    await importSample(page)
    const fitted = await restingCamera(page)
    await dragMap(page)
    const chosen = await restingCamera(page)
    const text = await savedPosition(page)
    const saved = text
      ? (JSON.parse(text) as { center: number[] }).center[0]
      : null
    console.log('MOVE562', when, fitted.lng, chosen.lng, saved)
    expect(Math.abs(chosen.lng - fitted.lng)).toBeGreaterThan(0.1)
    expect(saved).toBeCloseTo(chosen.lng, 4)
  })
}

test.describe('the box with more contrast', () => {
  test.use({ serviceWorkers: 'block' })
  for (const [width, height] of sizes) {
    test('the choice of letters at ' + width, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium')
      await page.setViewportSize({ width, height })
      await page.route('**/*.css', async (route) => {
        const response = await route.fetch()
        const body = (await response.text()).replaceAll(
          'color-mix(',
          'unknown-colour(',
        )
        await route.fulfill({ response, body })
      })
      await page.goto('/settings')
      const letters = page.getByRole('switch', {
        name: 'Plain letters for names',
      })
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({
          colorScheme,
          contrast: 'more',
          reducedMotion: 'reduce',
        })
        await expect(page.locator('html')).toHaveAttribute(
          'data-theme',
          colorScheme,
        )
        await expect(letters).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        await letters.evaluate((field) =>
          field.scrollIntoView({ block: 'center', behavior: 'instant' }),
        )
        const border = await letters.evaluate(
          (field) => getComputedStyle(field).borderTop,
        )
        const label = 'letters-' + width + '-' + colorScheme
        console.log('BOX562', label, border)
        await page.screenshot({ path: 'pictures/' + label + '.png' })
      }
    })
  }
})
