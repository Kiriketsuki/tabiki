/**
 * Issue 398: a phone takes the drawing memory of a map away when it needs it, for
 * example for the camera. Each page still opens, and the map comes back by itself.
 */
import { expect, test, type Page } from '@playwright/test'
import { STOP_LAYER_ID } from '@/domains/map/utils/layer-ids'
import { isMobile } from '@test/helpers/is-mobile'
import { restingCamera } from '@test/helpers/map-camera'
import { importSample, stubNetwork } from '@test/helpers/real-database'

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})
test.describe.configure({ timeout: 60_000 })

const SLOW = { timeout: 20_000 }

/** With `givesBack`, the phone returns the memory after a short time. */
async function takeMemory(page: Page, givesBack: boolean): Promise<void> {
  await page.evaluate(async (givesBack) => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      '[data-map-canvas] .maplibregl-canvas',
    )
    const memory = canvas
      ?.getContext('webgl2')
      ?.getExtension('WEBGL_lose_context')
    if (!canvas || !memory) throw new Error('The page has no map.')
    canvas.dataset['first'] = 'yes'
    const isLost = new Promise((resolve) =>
      canvas.addEventListener('webglcontextlost', resolve),
    )
    memory.loseContext()
    await isLost
    if (givesBack) setTimeout(() => memory.restoreContext(), 300)
  }, givesBack)
}

/** The routes are on the map, and each stop knows whether its day is active. */
const isComplete = (page: Page) =>
  page.evaluate((stopLayer) => {
    const root = document.querySelector('#app') as unknown as {
      __vue_app__: {
        config: {
          globalProperties: {
            $pinia: {
              _s: Map<string, { map: import('maplibre-gl').Map | null }>
            }
          }
        }
      }
    }
    const { _s } = root.__vue_app__.config.globalProperties.$pinia
    const map = _s.get('map-core')?.map
    const source = map?.style && map.getLayer(stopLayer)?.source
    if (!source) return false
    const { data } = map.getSource(source)?.serialize() as {
      data: GeoJSON.FeatureCollection
    }
    const hasRoute = map
      .getStyle()
      .layers.some(({ id }) => id.includes('route'))
    return (
      hasRoute &&
      data.features.length > 0 &&
      data.features.every(
        ({ properties }) =>
          map.getFeatureState({ source, id: properties?.itemId })['active'] !==
          undefined,
      )
    )
  }, STOP_LAYER_ID)

test.beforeEach(async ({ page }) => {
  await stubNetwork(page)
  await importSample(page)
  await restingCamera(page)
  await expect.poll(() => isComplete(page), SLOW).toBe(true)
})

test('a trip whose map lost its memory still opens another page', async ({
  page,
}) => {
  await takeMemory(page, false)
  await page.getByRole('link', { name: 'Settings', exact: true }).tap()
  await expect(
    page.getByRole('heading', { name: 'Settings', exact: true }),
  ).toBeVisible()
  await expect(page.locator('[data-map-canvas]')).toHaveCount(0)
})

test('a person can load the map again when the phone has no memory for it', async ({
  page,
}) => {
  await page.evaluate(() => {
    const { getContext } = HTMLCanvasElement.prototype
    // The map that is there keeps its context. Only a new map gets none.
    const first = document.querySelector('[data-map-canvas] .maplibregl-canvas')
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...wanted: Parameters<typeof getContext>
    ) {
      return this === first ? getContext.apply(this, wanted) : null
    } as typeof getContext
    addEventListener(
      'memory-is-back',
      () => (HTMLCanvasElement.prototype.getContext = getContext),
    )
  })
  await takeMemory(page, false)
  const button = page.getByRole('button', { name: 'Load the map again' })
  await expect(button).toBeVisible(SLOW)
  await expect(page.getByRole('alert')).toContainText(
    'The phone closed the map to free memory.',
  )
  await button.tap()
  await expect(button).toBeVisible(SLOW)

  await page.evaluate(() => dispatchEvent(new Event('memory-is-back')))
  await button.tap()
  await expect(button).toHaveCount(0, SLOW)
  await expect.poll(() => isComplete(page), SLOW).toBe(true)
})

for (const givesBack of [true, false]) {
  const name = givesBack
    ? 'the map comes back when the phone gives the memory back'
    : 'a new map comes when the phone keeps the memory'
  test(name, async ({ page }) => {
    const before = await restingCamera(page)
    await takeMemory(page, givesBack)
    // MapLibre can draw the first map again, but its stops then stay grey.
    const first = page.locator('[data-map-canvas] canvas[data-first]')
    await expect(first).toHaveCount(0, SLOW)
    await expect.poll(() => isComplete(page), SLOW).toBe(true)
    const after = await restingCamera(page)
    expect(after.lng).toBeCloseTo(before.lng, 1)
    expect(after.lat).toBeCloseTo(before.lat, 1)
    expect(after.zoom).toBeCloseTo(before.zoom, 1)
    await expect(page.getByTestId('destination-marker')).toHaveCount(2)
  })
}
