import { record } from './record'
import { expect, test } from '../e2e/fixtures'
import type { SeedTables } from '../helpers/seeded-db'
import { sampler } from './measure'
import { writeFileSync } from 'node:fs'
const phase = process.env.MOTION_PHASE || 'after'
for (const [device, width, height] of [
  ['desktop', 1440, 900],
  ['phone', 390, 844],
] as const) {
  test(device, async ({ seededPage: page }) => {
    await page.setViewportSize({ width, height })
    if (phase === 'reduced')
      await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.getByText('Japan 2026', { exact: true }).first().waitFor()
    await page.evaluate(() => {
      const key = '__trkip_e2e_tables__'
      const tables = JSON.parse(sessionStorage.getItem(key)!) as SeedTables
      for (let n = 0; n < 18; n++) {
        const id = 'journal-' + String(n).padStart(2, '0')
        tables.trips.push({ ...tables.trips[0], id, name: 'Journal stop ' + n })
        tables.destinations.push({
          ...tables.destinations[0],
          id: 'dest-' + id,
          trip_id: id,
        })
      }
      sessionStorage.setItem(key, JSON.stringify(tables))
    })
    await page.reload()
    await page
      .locator('[data-trip-id="journal-17"]')
      .waitFor({ state: 'attached' })
    const { measure, rows } = sampler(page)
    const trips = page.getByRole('link', { name: 'Trips' })
    const menu = page.locator('.radial-fab__button')
    async function exerciseControls(i: number) {
      await page.mouse.move(1, 1)
      await measure(
        'compass hover',
        '.kim-compass-0',
        () => trips.hover(),
        'pointerover',
      )
      await menu.hover()
      await measure(
        'press menu',
        '.radial-fab__button',
        () => page.mouse.down(),
        'pointerdown',
      )
      await page.mouse.move(1, 1)
      await page.mouse.up()
      await trips.focus()
      await page.keyboard.press('Tab')
      await measure(
        'keyboard focus',
        'a[aria-label="Trips"],.kim-compass-0',
        () => page.keyboard.press('Shift+Tab'),
        'keydown',
      )
      const ids = await page
        .locator('[data-trip-id]')
        .evaluateAll((els) => els.map((el) => el.getAttribute('data-trip-id')))
      const pin = page.getByRole('button', {
        name: 'Trip pin ' + ids[i % 2 ? 0 : ids.length - 1],
        exact: true,
      })
      await measure('pin to journal row', '[data-trip-id]', () =>
        pin.evaluate((el: HTMLElement) => el.click()),
      )
      await page.getByRole('link', { name: 'Settings' }).click()
      await page
        .getByRole('heading', { name: 'Settings', exact: true })
        .first()
        .waitFor()
      await page.evaluate(() => {
        const db = (
          window as unknown as {
            __e2e_db__: {
              execute: (sql: string, params?: unknown[]) => Promise<unknown>
            }
          }
        ).__e2e_db__
        const original = db.execute
        db.execute = async (sql, params) => {
          if (/from trips/i.test(sql)) {
            db.execute = original
            await new Promise((resolve) => setTimeout(resolve, 180))
          }
          return original(sql, params)
        }
      })
      await measure('loading trips', '.trips-view__state,[data-trip-id]', () =>
        trips.click(),
      )
      await page.getByText('Japan 2026', { exact: true }).first().waitFor()
    }
    if (process.env.MOTION_RECORD_CONTROLS) {
      await record(
        page,
        'docs/motion/' + phase + '-controls-' + device + '.mp4',
        async () => {
          await exerciseControls(0)
          await page.goto('/trips/japan-2026')
          await page.getByTestId('map-layer-control-pill').click()
          for (const direction of ['in', 'out']) {
            await page
              .getByTestId('map-layer-control-zoom-' + direction)
              .click()
            await page.waitForTimeout(650)
          }
        },
      )
      return
    }
    for (let i = 0; i < (phase === 'reduced' ? 1 : 10); i++)
      await exerciseControls(i)
    if (phase === 'reduced') {
      expect(
        rows.find((row) => row.action === 'compass hover')?.first,
      ).toBeNull()
      expect(rows.find((row) => row.action === 'press menu')?.first).toBeNull()
      expect(
        rows.find((row) => row.action === 'keyboard focus')?.first,
      ).toEqual(expect.any(Number))
    }
    writeFileSync(
      'docs/motion/' + phase + '-pointer-' + device + '.json',
      JSON.stringify(rows, null, 2),
    )
  })
}
