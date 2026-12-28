import { timeFields } from '@test/helpers/time-field'
import { test } from '../e2e/fixtures'
import { record } from './record'
const phase = process.env.MOTION_PHASE || 'after'
for (const [device, width, height] of [
  ['desktop', 1440, 900],
  ['phone', 390, 844],
] as const) {
  test(device, async ({ seededPage: page }) => {
    page.setDefaultTimeout(6000)
    await page.setViewportSize({ width, height })
    if (phase === 'reduced')
      await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
    )
    await page.goto('/trips/japan-2026')
    const button = (name: string) =>
      page.getByRole('button', { name, exact: true }).first()
    await button('Open all days').click()
    await record(
      page,
      'docs/motion/' + phase + '-detail-' + device + '.mp4',
      async () => {
        await page.getByTestId('map-layer-control-pill').click()
        await page.waitForTimeout(400)
        await page.getByTestId('map-layer-control-collapse').click()
        await button('Add stop').click()
        await page
          .getByPlaceholder('Name of the stop')
          .fill('Kyoto noodle stop')
        await button('meal').click()
        const times = timeFields(page)
        await times.nth(0).fill('14:00')
        await times.nth(1).fill('12:00')
        await page.waitForTimeout(500)
        await times.nth(1).fill('15:00')
        await button('Save').click()
        await page.getByText('Kyoto noodle stop', { exact: true }).click()
        await button('Delete').click()
        await button('Delete stop').click()
        for (const tab of ['bookings', 'budget', 'plan']) {
          await page.locator('#sheet-tab-' + tab).click()
          await page.waitForTimeout(400)
        }
        const handle = await page
          .getByRole('slider', { name: 'Drag to change the height' })
          .boundingBox()
        if (!handle) throw Error('Missing sheet handle')
        const x = handle.x + handle.width / 2,
          y = handle.y + handle.height / 2
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x, y - 90, { steps: 12 })
        await page.mouse.up()
        await page.waitForTimeout(300)
      },
    )
  })
}
