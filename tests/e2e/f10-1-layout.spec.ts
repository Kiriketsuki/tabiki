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
 *   (2) Plain paper and a line identify the current page.
 *   (3) A framed map and a trip index share the page. The bar labels Add.
 *   (4) Trip detail shows a framed map, its margin, the trip name, Plan/Bookings/Budget tabs.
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

    test('the shell shows the trips list and marks the current page', async ({
      seededPage: page,
    }) => {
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

      await expect(page.locator('body')).toHaveCSS('background-image', 'none')
      await expect(page.locator('main.app-shell__content')).toHaveCount(1)
      await expect(page.locator('nav.tab-bar')).toHaveCount(1)
      const current = tabBar.getByRole('link', { name: 'Trips' })
      await expect(current).toHaveAttribute('aria-current', 'page')
      expect(
        await current.evaluate(
          (link) => getComputedStyle(link, '::before').borderTopWidth,
        ),
      ).toBe('4px')

      await expect(page.locator('.field-journal')).toBeVisible()
      const map = page.locator('.paper-map')
      const index = page.locator('.field-journal')
      await expect(map).toBeVisible()
      if (viewport.width < 960) {
        await index.getByRole('button', { name: 'Filters and years' }).click()
      }
      await expect(
        page.getByRole('group', { name: 'Your trips by year' }),
      ).toBeVisible()
      const frame = await map.boundingBox()
      const list = await index.boundingBox()
      if (!frame || !list) throw new Error('The map or index has no size')
      if (viewport.width < 960) {
        expect(list.y).toBeGreaterThanOrEqual(frame.y + frame.height)
        expect(list.x).toBe(frame.x)
      } else {
        expect(list.x).toBeGreaterThanOrEqual(frame.x + frame.width)
        expect(list.y).toBe(frame.y)
      }
      await expect(
        tabBar.getByRole('button', { name: 'New trip or import' }),
      ).toHaveText('Add')

      await expect(page.locator('[data-view-mode="cards"]')).toHaveCount(0)
      await expect(page.locator('[data-view-mode="list"]')).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^Cards$/ })).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^List$/ })).toHaveCount(0)

      await page.screenshot({
        path: `playwright-report/f10-1-trips-${viewport.name}.png`,
        fullPage: false,
      })
    })

    test('trip detail is map-first with three sheet tabs', async ({
      seededPage: page,
    }) => {
      await page.goto(`/trips/${TRIP_SLUG}`)

      const mapSurface = page
        .locator('.trip-map-surface, [data-trip-map-surface]')
        .first()
      await expect(mapSurface).toBeVisible()

      await expect(
        page.getByRole('heading', { name: 'List Editor', exact: true }),
      ).toHaveCount(0)

      await expect(page.locator('[data-view-mode="cards"]')).toHaveCount(0)
      await expect(page.locator('[data-view-mode="list"]')).toHaveCount(0)

      // A map with north at the top needs no arrow. Its margin has the scale.
      await expect(page.locator('.map-margin')).toBeVisible()
      await expect(page.locator('.compass-rosette')).toBeHidden()

      const tabs = page.locator('[data-sheet-tab], [role="tab"]')
      await expect(tabs.filter({ hasText: /Plan/i }).first()).toBeVisible()
      await expect(tabs.filter({ hasText: /Bookings/i }).first()).toBeVisible()
      await expect(tabs.filter({ hasText: /Budget/i }).first()).toBeVisible()

      await page.screenshot({
        path: `playwright-report/f10-1-trip-detail-${viewport.name}.png`,
        fullPage: false,
      })
    })

    test('deprecated routes redirect into the sheet', async ({
      seededPage: page,
    }) => {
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
