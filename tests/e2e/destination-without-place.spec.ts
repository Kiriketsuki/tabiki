/**
 * Issue 184: a destination without coordinates must not land in the ocean at 0, 0.
 * These tests use the real database.
 */
import { expect, test } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'

// WebKit on Windows needs up to ten seconds to read the real database.
const SLOW = { timeout: 30_000 }

const PORTO = '    lat: 41.1579\n    lng: -8.6291\n'

test.describe('A destination without a place', () => {
  test.describe.configure({ timeout: 90_000 })
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    serviceWorkers: 'block',
  })

  for (const [name, lines] of [
    ['no coordinates', ''],
    ['0, 0', '    lat: 0\n    lng: 0\n'],
  ]) {
    test(`with ${name} is not on the map`, async ({ page }) => {
      await stubNetwork(page)
      await importSample(page, (file, text) =>
        file === 'trip.trkip' ? text.replace(PORTO, lines) : text,
      )
      const markers = page.getByTestId('destination-marker')
      await expect(markers.first()).toBeVisible(SLOW)
      await expect(markers).toHaveCount(1)
      await expect(markers).toHaveAttribute('aria-label', 'Lisbon')
    })
  }
})
