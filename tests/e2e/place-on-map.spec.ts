import { expect, test, type Page } from '@playwright/test'
import { readPlace } from '@/domains/trip/destination-drafts'
import { isMobile } from '@test/helpers/is-mobile'
import { saveTiles, serveTiles } from '@test/helpers/map-tiles'
import { importSample } from '@test/helpers/real-database'

test.use({
  viewport: { width: 320, height: 664 },
  hasTouch: true,
  isMobile,
  // In WebKit, the service worker gets the real map past the made-up one.
  serviceWorkers: 'block',
})

const LISBON = { lat: 38.7223, lng: -9.1393 }
const PLACE = 'Place on the map'
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })
const list = (page: Page) => page.getByRole('region', { name: 'Destinations' })
const step = (page: Page, name: string) =>
  page.getByRole('dialog', { name: `Where is ${name}?` })
const cross = (page: Page) => page.locator('.place-map__cross')

async function openTrip(page: Page): Promise<void> {
  await serveTiles(page)
  await importSample(page)
  await serveTiles(page)
  await page.goto('/trips/portugal-sample')
}

async function openLisbon(page: Page): Promise<void> {
  await button(page, 'Edit Portugal Sample').tap()
  await list(page).locator('.paper-row', { hasText: 'Lisbon' }).tap()
}

/** Moves the map below the cross, as a finger does. */
async function drag(page: Page, right: number, down: number): Promise<void> {
  const { x, y, width, height } = (await cross(page).boundingBox())!
  const [startX, startY] = [x + width / 2, y + height / 2]
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + right / 2, startY + down / 2, { steps: 4 })
  await page.mouse.move(startX + right, startY + down, { steps: 4 })
  // Without this pause, the map glides on after the finger leaves.
  await page.waitForTimeout(200)
  await page.mouse.up()
}

test('a person takes the place of a destination from the map', async ({
  page,
}) => {
  await openTrip(page)
  await openLisbon(page)
  const field = list(page).getByLabel(PLACE)
  const before = await field.inputValue()
  const choose = button(page, 'Choose on the map')
  await choose.tap()

  await expect(step(page, 'Lisbon')).toBeVisible()
  const take = button(page, 'Take the middle of the map')
  await expect(take).toBeEnabled()
  await expect(button(page, 'Save')).toHaveCount(0)
  await drag(page, -60, 0)
  await button(page, 'Back').tap()
  await expect(field).toHaveValue(before)
  await expect(choose).toBeFocused()

  await choose.tap()
  await expect(take).toBeEnabled()
  // The map goes to the left, so the cross stands farther to the east.
  await drag(page, -60, 0)
  await take.tap()
  await expect(page.getByRole('dialog', { name: 'Edit trip' })).toBeVisible()
  await expect(choose).toBeFocused()
  const text = await field.inputValue()
  expect(text).toMatch(/^-?\d+(\.\d{1,4})?, -?\d+(\.\d{1,4})?$/)
  const place = readPlace(text)!
  expect(place.lng).toBeGreaterThan(LISBON.lng + 0.001)
  expect(place.lng).toBeLessThan(LISBON.lng + 0.1)
  expect(place.lat).toBeCloseTo(LISBON.lat, 2)

  // Nothing is saved before "Save".
  await button(page, 'Cancel').tap()
  await button(page, 'Leave').tap()
  await openLisbon(page)
  await expect(field).toHaveValue(before)
  await choose.tap()
  await expect(take).toBeEnabled()
  await step(page, 'Lisbon').locator('canvas').focus()
  await page.keyboard.press('ArrowUp')
  await page.waitForTimeout(600)
  await take.tap()
  const north = await field.inputValue()
  expect(readPlace(north)!.lat).toBeGreaterThan(LISBON.lat + 0.001)
  await button(page, 'Save').tap()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await openLisbon(page)
  await expect(field).toHaveValue(north)
})

test('the form keeps what the person typed, and Escape leaves only the map', async ({
  page,
}) => {
  await openTrip(page)
  await openLisbon(page)
  await page.getByLabel('Name').first().fill('Portugal in May')
  await button(page, 'Add a destination').tap()
  await list(page).getByLabel('Name').fill('Faro')
  await button(page, 'Choose on the map').tap()
  await expect(step(page, 'Faro')).toBeVisible()
  await expect(button(page, 'Take the middle of the map')).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(step(page, 'Faro')).toHaveCount(0)
  await expect(page.getByLabel('Name').first()).toHaveValue('Portugal in May')
  await expect(list(page).getByLabel('Name')).toHaveValue('Faro')
})

test.describe('without a signal', () => {
  const loseSignal = (page: Page) =>
    page.addInitScript(() =>
      Object.defineProperty(navigator, 'onLine', { get: () => false }),
    )

  test('the saved map works, and says where it ends', async ({ page }) => {
    await openTrip(page)
    await loseSignal(page)
    await page.reload()
    // Without a service worker, a new page load empties the caches of WebKit.
    await saveTiles(page, 'portugal-sample', [LISBON])
    const asked: string[] = []
    page.on('request', (request) => asked.push(request.url()))
    await openLisbon(page)
    await button(page, 'Choose on the map').tap()
    const take = button(page, 'Take the middle of the map')
    await expect(take).toBeEnabled()
    const note = page.getByText('This place is outside your saved map.')
    await expect(note).toHaveCount(0)
    for (let times = 0; times < 6; times += 1) await drag(page, -110, 0)
    await expect(note).toBeVisible()
    await take.tap()
    await expect(list(page).getByLabel(PLACE)).toHaveValue(/^38\.\d+, -\d/)
    expect(asked.filter((url) => url.startsWith('https:'))).toEqual([])
  })

  test('a phone without a saved map says what helps', async ({ page }) => {
    await openTrip(page)
    await loseSignal(page)
    await page.reload()
    await openLisbon(page)
    await button(page, 'Choose on the map').tap()
    await expect(step(page, 'Lisbon').getByRole('alert')).toContainText(
      'copy the two numbers from a map app',
    )
    await expect(button(page, 'Take the middle of the map')).toHaveCount(0)
    await button(page, 'Back').tap()
    await expect(button(page, 'Choose on the map')).toBeFocused()
  })
})

for (const [name, width, height, text] of [
  ['a small phone', 320, 664, '100%'],
  ['a phone', 390, 664, '100%'],
  ['large letters', 320, 664, '130%'],
  ['a phone held sideways', 664, 320, '100%'],
  ['large letters sideways', 664, 320, '130%'],
] as const) {
  test(`the step fits ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openTrip(page)
    await page.evaluate((size) => {
      document.documentElement.style.fontSize = size
    }, text)
    await openLisbon(page)
    await button(page, 'Choose on the map').tap()
    const take = button(page, 'Take the middle of the map')
    await expect(take).toBeEnabled()
    const map = (await page.locator('.place-map__frame').boundingBox())!
    expect(Math.min(map.width, map.height)).toBeGreaterThanOrEqual(140)
    for (const control of ['Zoom in', 'Zoom out', 'Back']) {
      const one = button(page, control)
      const box = (await one.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      expect(box.y + box.height).toBeLessThanOrEqual(height)
    }
    // The cross and the button stand on the screen together, without a scroll.
    await expect(take).toBeInViewport({ ratio: 1 })
    await expect(cross(page)).toBeInViewport({ ratio: 1 })
    await take.tap()
    await expect(list(page).getByLabel(PLACE)).toHaveValue(/^38\.72/)
  })
}
