/**
 * F10.1 — Layout & Design Depth end-to-end contract.
 *
 * Asserts the Must-Have acceptance criteria for F10.1 across three viewports:
 * - 375 (mobile)
 * - 768 (tablet)
 * - 1440 (desktop)
 *
 * Checks:
 *   (1) Bottom tab bar always visible, no sidebar.
 *   (2) Body has a non-empty background-image (parchment texture).
 *   (3) Trips list mounts FieldJournalCard + TravelYearWaveform, no Cards/List toggle.
 *   (4) Trip detail mounts TripMapSurface fullscreen, CompassRosette, banner, Plan/Bookings/Budget tabs.
 *   (5) Deprecated routes /trips/:slug/bookings and /budget redirect to ?sheet=.
 *   (6) /map redirects to /.
 *   (7) Captures one screenshot per viewport into playwright-report/.
 */

import { test, expect } from './fixtures'

const VIEWPORTS = [
  { name: '375', width: 375, height: 812 },
  { name: '768', width: 768, height: 1024 },
  { name: '1440', width: 1440, height: 900 },
] as const

const TRIP_SLUG = 'japan-2026'

for (const viewport of VIEWPORTS) {
  test.describe(`F10.1 layout · ${viewport.name}px`, () => {
    test.use({
      viewport: { width: viewport.width, height: viewport.height },
    })

    test('shell + trips list + texture render correctly', async ({ seededPage: page }) => {
      await page.goto('/')

      const tabBar = page.locator('.tab-bar')
      await expect(tabBar).toBeVisible()
      const tabBox = await tabBar.boundingBox()
      expect(tabBox).not.toBeNull()
      if (tabBox) {
        expect(Math.round(tabBox.x)).toBe(0)
        expect(Math.round(tabBox.width)).toBe(viewport.width)
        expect(Math.round(tabBox.y + tabBox.height)).toBeGreaterThanOrEqual(
          viewport.height - 4,
        )
      }

      await expect(page.locator('aside.sidebar')).toHaveCount(0)

      const bodyBg = await page.evaluate(
        () => getComputedStyle(document.body).backgroundImage,
      )
      expect(bodyBg).not.toBe('none')
      expect(bodyBg.length).toBeGreaterThan(0)

      await expect(page.locator('.field-journal')).toBeVisible()
      await expect(page.locator('.waveform')).toBeVisible()

      await expect(page.locator('[data-view-mode="cards"]')).toHaveCount(0)
      await expect(page.locator('[data-view-mode="list"]')).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: /^Cards$/ }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: /^List$/ }),
      ).toHaveCount(0)

      await page.screenshot({
        path: `playwright-report/f10-1-trips-${viewport.name}.png`,
        fullPage: false,
      })
    })

    test('trip detail is map-first with three sheet tabs', async ({ seededPage: page }) => {
      await page.goto(`/trips/${TRIP_SLUG}`)

      const mapSurface = page.locator('.trip-map-surface, [data-trip-map-surface]').first()
      await expect(mapSurface).toBeVisible()

      await expect(
        page.getByRole('heading', { name: 'List Editor', exact: true }),
      ).toHaveCount(0)

      await expect(page.locator('[data-view-mode="cards"]')).toHaveCount(0)
      await expect(page.locator('[data-view-mode="list"]')).toHaveCount(0)

      const compass = page.locator(
        '.compass-rosette, [data-compass-rosette]',
      )
      await expect(compass.first()).toBeVisible()

      const tabs = page.locator('[data-sheet-tab], [role="tab"]')
      await expect(
        tabs.filter({ hasText: /Plan/i }).first(),
      ).toBeVisible()
      await expect(
        tabs.filter({ hasText: /Bookings/i }).first(),
      ).toBeVisible()
      await expect(
        tabs.filter({ hasText: /Budget/i }).first(),
      ).toBeVisible()

      await page.screenshot({
        path: `playwright-report/f10-1-trip-detail-${viewport.name}.png`,
        fullPage: false,
      })
    })

    test('deprecated routes redirect into the sheet', async ({ seededPage: page }) => {
      await page.goto(`/trips/${TRIP_SLUG}/bookings`)
      await expect(page).toHaveURL(
        new RegExp(`/trips/${TRIP_SLUG}\\?sheet=bookings$`),
      )

      await page.goto(`/trips/${TRIP_SLUG}/budget`)
      await expect(page).toHaveURL(
        new RegExp(`/trips/${TRIP_SLUG}\\?sheet=budget$`),
      )

      await page.goto('/map')
      await expect(page).toHaveURL(/\/$/)
    })
  })
}
