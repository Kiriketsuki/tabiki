import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

async function openMapTools(page: Page): Promise<void> {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  await page.setViewportSize({ width: 1280, height: 1400 })
  await page.goto('/trips/japan-2026')
  await page.getByTestId('map-layer-control-pill').click()
  await page.getByTestId('map-layer-control-zoom-in').scrollIntoViewIfNeeded()
  // Lets the first camera fit end before a test reads the zoom.
  await page.waitForTimeout(1000)
}

/** The first zoom of a test counts only after the app saved it. */
async function firstSavedZoom(page: Page): Promise<number> {
  await expect.poll(() => savedZoom(page)).not.toBeNaN()
  await page.waitForTimeout(600)
  return savedZoom(page)
}

/** The app saves the viewport each time the camera stops. */
function savedZoom(page: Page): Promise<number> {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) =>
      name.includes('viewport'),
    )
    return key ? JSON.parse(localStorage.getItem(key)!).zoom : NaN
  })
}

test('a panel that closes does not take a tap', async ({ seededPage }) => {
  await openMapTools(seededPage)
  await seededPage.getByTestId('map-layer-control-zoom-out').click()
  const before = await firstSavedZoom(seededPage)

  // A long transition keeps the panel on screen while the test taps it.
  await seededPage.addStyleTag({
    content: ':root { --motion-panel: 20s; --motion-feedback: 20s }',
  })
  await seededPage.getByTestId('map-layer-control-collapse').click()
  const zoomIn = seededPage.getByTestId('map-layer-control-zoom-in')
  await seededPage.waitForTimeout(100)
  const box = (await zoomIn.boundingBox())!
  await seededPage.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await seededPage.waitForTimeout(600)

  await expect(zoomIn).toBeAttached()
  expect(await savedZoom(seededPage)).toBe(before)
})

test('two fast taps zoom two full steps', async ({ seededPage }) => {
  await openMapTools(seededPage)
  await seededPage.getByTestId('map-layer-control-zoom-out').click()
  const before = await firstSavedZoom(seededPage)

  await seededPage.addStyleTag({
    content: ':root { --motion-camera-orient: 1500ms }',
  })
  const zoomIn = seededPage.getByTestId('map-layer-control-zoom-in')
  await zoomIn.click()
  await seededPage.waitForTimeout(60)
  await zoomIn.click()

  await expect
    .poll(async () => (await savedZoom(seededPage)) - before)
    .toBeCloseTo(2, 2)
})
