/** Issue 480: the margin of a map and the title of the import look the same everywhere. */
import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { isMobile } from '@test/helpers/is-mobile'
import { serveTiles } from '@test/helpers/map-tiles'
import { previewSample } from '@test/helpers/real-database'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'

const LISBON = 'Europe/Lisbon'

test.use({
  timezoneId: LISBON,
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

async function open(page: Page, path: string): Promise<void> {
  await serveTiles(page)
  // A map without a source of streets has nobody to credit.
  await page.route('https://tiles.openfreemap.org/styles/**', (route) =>
    route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        version: 8,
        sources: {
          openmaptiles: {
            type: 'vector',
            url: 'https://tiles.openfreemap.org/planet',
          },
        },
        layers: [],
      },
    }),
  )
  await installSeededDb(page, seedOf(sampleTrip()))
  // On a day of the trip, the start page is Today and not the list.
  await page.clock.install({
    time: instantAt(
      path === '/' ? '2027-04-01' : '2027-05-14',
      '13:05',
      LISBON,
    ),
  })
  await page.goto(path)
}

for (const [name, path] of [
  ['the trips', '/'],
  ['the plan', '/trips/portugal-sample'],
  ['Today', '/trips/portugal-sample/today'],
]) {
  test(`the margin of the map has one form on ${name}`, async ({ page }) => {
    await open(page, path)
    const scale = page.locator('.map-scale')
    await expect(scale).toHaveText(/\d+ k?m/)
    const [line, bar] = await Promise.all([
      scale.boundingBox(),
      page.locator('.map-scale__bar').boundingBox(),
    ])
    // The words stand beside the bar, so the line is not much higher than a word.
    expect(line!.height).toBeLessThan(24)
    expect(bar!.x).toBe(line!.x)

    const credits = page.locator('.map-credits')
    const names = credits.getByRole('link')
    await expect(names).toHaveText([
      'OpenFreeMap',
      '© OpenMapTiles',
      '© OpenStreetMap contributors',
    ])
    const box = (await credits.boundingBox())!
    expect(box.x + box.width).toBeGreaterThan(390 - 20)
    // The sign © and its name stay together.
    for (const link of await names.all())
      expect((await link.boundingBox())!.height).toBeLessThan(24)
  })
}

test('the name OpenFreeMap stays whole at the largest phone size', async ({
  page,
}) => {
  await page.setViewportSize({ width: 414, height: 896 })
  await open(page, '/')
  const name = page
    .locator('.map-credits')
    .getByRole('link', { name: 'OpenFreeMap' })
  // The credit has the whole line until the map brings its scale.
  await expect(page.locator('.map-scale__bar')).toBeVisible()
  await expect(name).toBeVisible()
  await page.evaluate(async () => {
    document.documentElement.style.fontSize = '312%'
    await document.fonts.ready
  })
  await expect
    .poll(() =>
      name.evaluate((link) => {
        const line = parseFloat(getComputedStyle(link).lineHeight)
        return link.getBoundingClientRect().height / line
      }),
    )
    .toBeCloseTo(1, 1)
})

test('the credits take two lines beside the scale and the size of the map', async ({
  page,
}) => {
  await open(page, '/trips/portugal-sample')
  await page.getByRole('button', { name: 'Close this day' }).tap()
  const line = page.locator('.map-credits')
  await expect(line.getByRole('link')).toHaveCount(3)
  await expect(page.locator('.map-scale__bar')).toBeVisible()
  expect((await line.boundingBox())!.height).toBeLessThan(56)
})

test('one line stands above the words that open more', async ({ page }) => {
  await open(page, '/trips/portugal-sample/bookings/sample-hotel-porto')
  const more = page.locator('details', { hasText: 'Other stops' })
  await expect(more).toHaveCSS('border-top-width', '0px')
})

for (const width of [320, 360, 375, 390, 430])
  test(`the margin of the map keeps its height at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 })
    let send = () => {}
    const held = new Promise<void>((resolve) => (send = resolve))
    await open(page, '/trips/portugal-sample')
    // The first map waits, as with a slow signal.
    await page.route('https://tiles.openfreemap.org/planet', async (route) => {
      await held
      await route.fallback()
    })
    await page.reload()
    const margin = page.locator('.map-margin').first()
    const height = async () => (await margin.boundingBox())?.height
    await expect(margin.getByRole('link')).toHaveCount(3)
    const before = await height()
    // The credits and "Save the map" have 48 each. The smallest phone needs a line more.
    expect(before).toBeLessThanOrEqual(width < 360 ? 116 : 96)
    await expect(page.locator('.maplibregl-ctrl-attrib a')).toHaveCount(0)

    send()
    await expect(page.locator('.maplibregl-ctrl-attrib a')).toHaveCount(3)
    await expect(page.locator('.map-scale__bar').first()).toBeVisible()
    expect(await height()).toBe(before)
  })

test('the title of the import keeps its size', async ({ page }) => {
  const size = () =>
    page
      .getByRole('heading', { name: 'Import trip' })
      .evaluate((title) => getComputedStyle(title).fontSize)
  await page.goto('/import')
  const first = await size()
  await previewSample(page)
  await expect(page.getByText('Everything is fine')).toBeVisible()
  expect(await size()).toBe(first)
})
