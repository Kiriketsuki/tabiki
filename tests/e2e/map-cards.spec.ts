/**
 * Issue 22: a map card stays above the trip sheet, and only one card is open.
 */
import type { Locator, Page } from '@playwright/test'
import { stubPlaceServer } from '@test/helpers/place-server'
import { installSeededDb, type SeedData } from '@test/helpers/seeded-db'
import { test, expect, SEED } from './fixtures'
import { isMobile } from '@test/helpers/is-mobile'

const VIEWPORTS = [
  { width: 390, height: 664 },
  { width: 360, height: 640 },
  { width: 1440, height: 900 },
] as const
const SMALLEST_SHEET_PX = 96
const PLACE_NAME = 'Sample Museum'
/**
 * At this zoom, the two stops lie 110px left and right of the centre. The centre
 * lies north of them, so they stay below the trip banner of a phone.
 */
const START_VIEW = { center: [139.7, 35.72], zoom: 9.6, bearing: 0, pitch: 0 }
const STOP_OFFSET_PX = 110

/** Two stops on one line of latitude, so their route crosses the map centre. */
const SEED_WITH_STOPS: SeedData = {
  ...SEED,
  items: SEED.items.map((item) => {
    if (item['id'] === 'item-1')
      return {
        ...item,
        location_name: 'Ichiran',
        location_lat: 35.68,
        location_lng: 139.6,
      }
    if (item['id'] === 'item-2')
      return {
        ...item,
        location_name: 'Senso-ji',
        location_lat: 35.68,
        location_lng: 139.8,
      }
    return item
  }),
}

// In WebKit, a request passes the service worker and misses the made-up answer.
test.use({ serviceWorkers: 'block' })

async function openTrip(page: Page): Promise<void> {
  await installSeededDb(page, SEED_WITH_STOPS)
  await page.addInitScript(
    (view) =>
      localStorage.setItem(
        'trkip:map:viewport:japan-2026',
        JSON.stringify(view),
      ),
    START_VIEW,
  )
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  await stubPlaceServer(page, [
    { lat: 35.68, lon: 139.7, tags: { name: PLACE_NAME, tourism: 'museum' } },
  ])
  await page.goto('/trips/japan-2026')
  await expect(page.locator('.maplibregl-canvas')).toBeVisible()
  // Lets the map draw its stops and routes before a test taps them.
  await page.waitForTimeout(1500)
}

async function openPlaceFromSearch(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Find a place' }).click()
  const tools = page.getByRole('region', { name: 'Find a place' })
  await tools.getByTestId('map-layer-control-category').selectOption('sights')
  await tools.getByRole('button', { name: 'Search', exact: true }).click()
  await tools.getByRole('button', { name: new RegExp(PLACE_NAME) }).click()
}

const placeCard = (page: Page) => page.getByTestId('pin-bottom-sheet')
const routeCard = (page: Page) => page.getByTestId('route-card')
const tripSheet = (page: Page) =>
  page.getByRole('region', { name: 'Plan and bookings' })
/** The scale and the credits stand below the frame of the map. */
const mapMargin = (page: Page) => page.locator('.map-margin')

async function heightOf(locator: Locator): Promise<number> {
  return Math.round((await locator.boundingBox())?.height ?? 0)
}

async function expectAboveSheet(page: Page, card: Locator): Promise<void> {
  await expect(card).toBeVisible()
  await expect.poll(() => heightOf(tripSheet(page))).toBe(SMALLEST_SHEET_PX)
  await expect(async () => {
    const cardBox = await card.boundingBox()
    const sheetBox = await tripSheet(page).boundingBox()
    const bannerBox = await page.locator('.trip-detail__banner').boundingBox()
    if (!cardBox || !sheetBox || !bannerBox)
      throw new Error('A part of the trip page has no dimensions')
    expect(cardBox.y + cardBox.height).toBeLessThanOrEqual(sheetBox.y)
    expect(cardBox.y).toBeGreaterThanOrEqual(bannerBox.y + bannerBox.height)
  }).toPass({ timeout: 5000 })
}

/**
 * The cursor changes near a route, on both sides of its line. So the line lies in
 * the middle of that area.
 */
async function findRouteLine(page: Page): Promise<{ x: number; y: number }> {
  const canvas = page.locator('.maplibregl-canvas')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('The map has no dimensions')
  // The destination marker covers the centre, so look beside it.
  const x = box.x + box.width / 2 + 40
  const near: number[] = []
  for (let y = box.y + 4; y < box.y + box.height; y += 3) {
    await page.mouse.move(x, y)
    const cursor = await canvas.evaluate(
      (element) => (element as HTMLElement).style.cursor,
    )
    if (cursor === 'pointer') near.push(y)
    else if (near.length > 0) break
  }
  const [first] = near
  const last = near.at(-1)
  if (first === undefined || last === undefined)
    throw new Error('The map shows no route line')
  return { x, y: Math.round((first + last) / 2) }
}

for (const viewport of VIEWPORTS) {
  test.describe(`Map cards at ${viewport.width} by ${viewport.height}`, () => {
    test.use({ viewport })

    test('a place card sits above the sheet and gives the height back', async ({
      page,
    }) => {
      await openTrip(page)
      const before = await heightOf(tripSheet(page))
      expect(before).toBeGreaterThan(SMALLEST_SHEET_PX)

      await openPlaceFromSearch(page)
      await expectAboveSheet(page, placeCard(page))
      await expect(
        page.getByRole('region', { name: 'Find a place' }),
      ).toHaveCount(0)

      await placeCard(page).getByRole('button', { name: 'Close' }).click()
      await expect(placeCard(page)).toHaveCount(0)
      await expect.poll(() => heightOf(tripSheet(page))).toBe(before)
      await expect(mapMargin(page)).toBeVisible()
    })

    test('a route card sits above the sheet, and a tap on the map closes it', async ({
      page,
    }) => {
      await openTrip(page)
      const before = await heightOf(tripSheet(page))

      const line = await findRouteLine(page)
      await page.mouse.click(line.x, line.y)
      await expectAboveSheet(page, routeCard(page))

      const map = await page.locator('.maplibregl-canvas').boundingBox()
      if (!map) throw new Error('The map has no dimensions')
      await page.mouse.click(viewport.width * 0.7, map.y + 20)
      await expect(routeCard(page)).toHaveCount(0)
      await expect.poll(() => heightOf(tripSheet(page))).toBe(before)
    })
  })
}

test('a tap on a stop opens its place card, not the route under it', async ({
  page,
}) => {
  await page.setViewportSize(VIEWPORTS[0])
  await openTrip(page)
  const line = await findRouteLine(page)
  await page.mouse.click(VIEWPORTS[0].width / 2 - STOP_OFFSET_PX, line.y)
  await expectAboveSheet(page, placeCard(page))
  await expect(placeCard(page)).toContainText('Lunch at Ichiran')
  await expect(routeCard(page)).toHaveCount(0)

  // The first use of the keyboard after a click must show the line too.
  await page.keyboard.press('Shift+Tab')
  const close = placeCard(page).getByRole('button', { name: 'Close' })
  await expect(close).toBeFocused()
  await expect(close).toHaveCSS('outline-style', 'solid')
})

test('the sheet keeps the height that a person chooses over a card', async ({
  page,
}) => {
  await page.setViewportSize(VIEWPORTS[0])
  await openTrip(page)
  await openPlaceFromSearch(page)
  await expectAboveSheet(page, placeCard(page))

  const handle = page.getByRole('slider', { name: 'Drag to change the height' })
  await handle.press('ArrowUp')
  await expect(placeCard(page)).toHaveCount(0)
  await expect(handle).toHaveAttribute('aria-valuenow', '55')
})

test.describe('Map cards with a finger', () => {
  test.use({ viewport: VIEWPORTS[0], hasTouch: true, isMobile })

  test('one tap on a stop opens its place card', async ({ page }) => {
    await openTrip(page)
    const line = await findRouteLine(page)
    await page.touchscreen.tap(
      VIEWPORTS[0].width / 2 - STOP_OFFSET_PX,
      line.y + 1,
    )
    await expectAboveSheet(page, placeCard(page))
    await expect(placeCard(page)).toContainText('Lunch at Ichiran')
  })

  test('a tap 18px beside a route or a stop opens its card', async ({
    page,
  }) => {
    await openTrip(page)
    const line = await findRouteLine(page)
    const middleX = VIEWPORTS[0].width / 2

    await page.touchscreen.tap(middleX + 40, line.y + 18)
    await expectAboveSheet(page, routeCard(page))
    await expect(routeCard(page)).toContainText('Way to the next stop')
    await page.keyboard.press('Escape')
    await expect(routeCard(page)).toHaveCount(0)
    // MapLibre reads a second tap within half a second as a zoom.
    await page.waitForTimeout(700)

    await page.touchscreen.tap(middleX - STOP_OFFSET_PX + 18, line.y)
    await expectAboveSheet(page, placeCard(page))
    await expect(routeCard(page)).toHaveCount(0)
  })

  test('a stop low on the map moves above its card', async ({ page }) => {
    await openTrip(page)
    const handle = page.getByRole('slider', {
      name: 'Drag to change the height',
    })
    await handle.press('ArrowDown')
    await expect.poll(() => heightOf(tripSheet(page))).toBe(SMALLEST_SHEET_PX)
    const line = await findRouteLine(page)
    await page.touchscreen.tap(
      VIEWPORTS[0].width / 2 - STOP_OFFSET_PX,
      line.y + 1,
    )
    await expectAboveSheet(page, placeCard(page))

    await expect(async () => {
      const cardBox = await placeCard(page).boundingBox()
      const marker = await page.getByTestId('destination-marker').boundingBox()
      if (!cardBox || !marker) throw new Error('A part has no dimensions')
      // The marker of the trip lies on the same line as the tapped stop.
      expect(line.y).toBeGreaterThan(cardBox.y)
      expect(marker.y + marker.height).toBeLessThan(cardBox.y)
    }).toPass({ timeout: 5000 })
  })
})

for (const viewport of VIEWPORTS) {
  test(`the trip banner covers no stop at ${viewport.width} by ${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    const [tokyo] = SEED.destinations ?? []
    await installSeededDb(page, {
      ...SEED,
      destinations: [
        { ...tokyo, id: 'north-west', name: 'North west', lat: 36.4, lng: 139 },
        { ...tokyo, id: 'south-east', name: 'South east', lat: 35, lng: 140 },
      ],
    })
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    )
    await page.goto('/trips/japan-2026')
    const markers = page.getByTestId('destination-marker')
    await expect(markers).toHaveCount(2)

    await expect(async () => {
      const banner = await page.locator('.trip-detail__banner').boundingBox()
      const margin = await mapMargin(page).boundingBox()
      if (!banner || !margin) throw new Error('A part has no dimensions')
      for (const marker of await markers.all()) {
        const box = await marker.boundingBox()
        if (!box) throw new Error('A stop has no dimensions')
        expect(box.y).toBeGreaterThanOrEqual(banner.y + banner.height)
        expect(box.y + box.height).toBeLessThanOrEqual(margin.y)
      }
    }).toPass({ timeout: 10_000 })
  })
}
