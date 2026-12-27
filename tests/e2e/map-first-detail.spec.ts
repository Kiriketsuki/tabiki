import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

const TRIP_URL = '/trips/japan-2026'

async function gotoTrip(page: Page): Promise<void> {
  await page.goto(TRIP_URL)
  await expect(page.getByRole('heading', { name: 'Japan 2026' })).toBeVisible()
  await expect(page.locator('[data-trip-map-surface]')).toBeVisible()
}

test.describe('Map-first trip detail', () => {
  test('keeps the same map surface mounted while switching sheet tabs', async ({
    seededPage,
  }) => {
    await gotoTrip(seededPage)
    const mapSurface = seededPage.locator('[data-trip-map-surface]')
    await mapSurface.evaluate((element) => {
      element.setAttribute('data-mount-sentinel', 'preserved')
    })

    for (const tab of ['bookings', 'budget', 'plan']) {
      await seededPage.getByRole('tab', { name: tab, exact: true }).click()
      await expect(mapSurface).toHaveAttribute(
        'data-mount-sentinel',
        'preserved',
      )
    }

    await expect(seededPage.locator('[data-view-mode]')).toHaveCount(0)
    await expect(seededPage.locator('[data-map-panel]')).toHaveCount(0)
  })

  test('opens item details without replacing the map-first layout', async ({
    seededPage,
  }) => {
    await gotoTrip(seededPage)
    await seededPage.getByRole('button', { name: 'Open all days' }).click()
    await seededPage.getByText('Tokyo Station', { exact: true }).click()

    await expect(
      seededPage.getByRole('heading', { name: 'Tokyo Station' }),
    ).toBeVisible()
    await expect(seededPage.locator('[data-trip-map-surface]')).toBeVisible()
    // The stop window is modal, so the page behind it has no role for a screen
    // reader. The sheet itself is still there.
    await expect(
      seededPage.locator('[aria-label="Plan and bookings"]'),
    ).toBeVisible()
  })
})
