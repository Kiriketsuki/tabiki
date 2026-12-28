import { timeFields } from '@test/helpers/time-field'
import { sampler } from './measure'
import { test, expect } from '../e2e/fixtures'
import { writeFileSync } from 'node:fs'
const phase = process.env.MOTION_PHASE || 'after'
for (const [device, width, height] of [
  ['desktop', 1440, 900],
  ['phone', 390, 844],
] as const) {
  test(device, async ({ seededPage: page }) => {
    test.setTimeout(240000)
    page.setDefaultTimeout(5000)
    if (phase === 'reduced')
      await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width, height })
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    )
    await page.goto('/trips/japan-2026')
    const button = (name: string) =>
      page.getByRole('button', { name, exact: true }).first()
    await button('Open all days').click()
    // Offset the map so its destination marker moves when the camera zooms.
    const canvas = page.locator('.maplibregl-canvas')
    const mapBox = (await canvas.boundingBox())!
    const x = mapBox.x + mapBox.width * 0.45,
      y = mapBox.y + mapBox.height * 0.25
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 48, y + 20, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(500)
    const added = page.getByText('Motion audit lunch', { exact: true })
    const { rows, measure } = sampler(page)
    for (let i = 0; i < (phase === 'reduced' ? 1 : 10); i++) {
      const layers = page.getByTestId('map-layer-control-pill')
      await measure(
        'map layers open',
        '[data-testid="map-layer-control"]',
        () => layers.click(),
      )
      for (const zoom of ['in', 'out']) {
        await measure(
          'camera zoom ' + zoom,
          '[data-testid="destination-marker"]',
          () => page.getByTestId('map-layer-control-zoom-' + zoom).click(),
        )
      }
      await measure(
        'map layers close',
        '[data-testid="map-layer-control"]',
        () => page.getByTestId('map-layer-control-collapse').click(),
      )
      const handle = page.getByRole('slider', {
        name: 'Drag to change the height',
      })
      const box = (await handle.boundingBox())!
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await measure(
        'drag sheet',
        '[aria-label="Trip sheet"]',
        async () => {
          await page.mouse.move(x, y + (i % 2 ? 32 : -32), { steps: 6 })
          await page.mouse.up()
        },
        'pointermove',
      )
      if (await button('Open all days').isVisible())
        await button('Open all days').click()
      await measure(
        'open item editor',
        '[placeholder="Name of the stop"]',
        () => button('Add stop').click(),
      )
      await page.getByPlaceholder('Name of the stop').fill('Motion audit lunch')
      await button('meal').click()
      const times = timeFields(page)
      await times.nth(0).fill('14:00')
      await measure(
        'invalid time',
        'p.text-accent-danger',
        () => times.nth(1).fill('12:00'),
        'input',
      )
      await expect(
        page.getByText('The end must be later than the start.'),
      ).toBeVisible()
      await times.nth(1).fill('15:00')
      await measure('save and insert', '[data-day-id="day-1"]', () =>
        button('Save').click(),
      )
      await added.click()
      await button('Delete').click()
      await measure('confirm and remove', '[data-day-id="day-1"]', () =>
        button('Delete stop').click(),
      )
      await expect(added).toHaveCount(0)
      for (const name of ['Bookings', 'Budget', 'Plan']) {
        await measure(name + ' tab', '[role="tabpanel"]', () =>
          page.locator('#sheet-tab-' + name.toLowerCase()).click(),
        )
      }
    }
    for (const zoom of rows.filter((row) =>
      row.action.startsWith('camera zoom'),
    )) {
      expect(zoom.first).not.toBeNull()
      // An accidentally near-zero duration looks fast but removes the spatial cue.
      if (phase === 'reduced') expect(zoom.settled).toBeLessThan(100)
      else expect(zoom.settled).toBeGreaterThan(100)
    }
    writeFileSync(
      'docs/motion/' + phase + '-detail-' + device + '.json',
      JSON.stringify(rows, null, 2),
    )
  })
}
