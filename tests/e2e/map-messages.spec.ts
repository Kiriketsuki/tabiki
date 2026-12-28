/** Issue 186: a person reads each message of the map on a phone. */
import { isMobile } from '@test/helpers/is-mobile'
import { PLACE_SERVER } from '@test/helpers/place-server'
import { expect, test } from './fixtures'

test.use({
  hasTouch: true,
  isMobile,
  // In WebKit, a request passes the service worker and misses the made-up answer.
  serviceWorkers: 'block',
})

for (const viewport of [
  { width: 390, height: 664 },
  { width: 320, height: 568 },
]) {
  test(`all three messages are in full view at ${viewport.width} by ${viewport.height}`, async ({
    seededPage: page,
  }) => {
    await page.setViewportSize(viewport)
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    )
    await page.route(PLACE_SERVER, (route) => route.fulfill({ status: 504 }))
    await page.goto('/trips/japan-2026')
    await page.getByRole('button', { name: 'Find a place' }).tap()
    const tools = page.getByRole('region', { name: 'Find a place' })
    await tools.getByLabel('Search', { exact: true }).fill('Ueno')
    await tools.getByRole('button', { name: 'Search', exact: true }).tap()
    await expect(tools.getByRole('alert')).toBeVisible()
    await tools.getByRole('button', { name: 'Busy areas' }).tap()
    await tools.getByRole('button', { name: 'Street photos' }).tap()
    await tools.getByRole('button', { name: 'Close' }).tap()
    await expect(tools).toHaveCount(0)

    const sheet = page.getByRole('region', { name: 'Plan and bookings' })
    for (const text of [
      'The search did not work. Try again.',
      / busy areas?/,
      'Street photos are not available yet.',
    ]) {
      const message = page.locator('.trip-map-surface__lines span', {
        hasText: text,
      })
      await expect(message).toBeInViewport({ ratio: 1 })
      const box = (await message.boundingBox())!
      const top = (await sheet.boundingBox())!.y
      expect(box.y + box.height).toBeLessThanOrEqual(top)
      // Nothing lies over the first or the last letter.
      const isClear = await message.evaluate((element) => {
        const range = document.createRange()
        range.selectNodeContents(element)
        const lines = [...range.getClientRects()]
        return [lines[0], lines[lines.length - 1]].every((line) =>
          element.contains(
            document.elementFromPoint(
              line.left + line.width / 2,
              line.top + line.height / 2,
            ),
          ),
        )
      })
      expect(isClear).toBe(true)
    }
  })
}
