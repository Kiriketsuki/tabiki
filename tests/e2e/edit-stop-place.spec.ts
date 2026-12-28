/**
 * Issue 139: an edit of a stop keeps its place on the map. These tests use the
 * real database. They must not set window.__e2e_db__.
 */
import { devices, expect, test, type Page } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'
import { isMobile } from '@test/helpers/is-mobile'

// WebKit on Windows needs up to ten seconds to read the real database.
const SLOW = { timeout: 30_000 }
const LUNCH = 'Lunch at the food market'
const NEW_NAME = 'Late lunch'
const LUNCH_AT = [-9.1459, 38.707]

/** The place of each stop that the map holds, with the ID of the stop. */
function stopsOnMap(page: Page): Promise<Record<string, number[]>> {
  return page.evaluate(() => {
    const root = document.querySelector('#app') as unknown as {
      // Right after a reload, the app has not started yet.
      __vue_app__?: {
        config: {
          globalProperties: {
            $pinia: {
              _s: Map<string, { map: import('maplibre-gl').Map | null }>
            }
          }
        }
      }
    } | null
    const pinia = root?.__vue_app__?.config.globalProperties.$pinia
    const source = pinia?._s
      .get('map-core')
      ?.map?.getSource('itinerary-markers')
    const { data } = (source?.serialize() ?? {}) as {
      data?: GeoJSON.FeatureCollection<GeoJSON.Point>
    }
    return Object.fromEntries(
      (data?.features ?? []).map((stop) => [
        String(stop.properties?.['itemId'] ?? stop.id),
        stop.geometry.coordinates,
      ]),
    )
  })
}

const placeOfLunch = async (page: Page): Promise<number[] | undefined> =>
  (await stopsOnMap(page))['lunch-market']

async function openEditor(page: Page, name: string): Promise<void> {
  // Without a place, the line above the days names the stop too, and it leads to a map.
  const row = page.locator('[data-item-id]', { hasText: name })
  await row.tap(SLOW)
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await page.getByRole('button', { name: 'Edit', exact: true }).tap()
}

async function save(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: 'Save', exact: true })
  await button.tap()
  await expect(button).toBeHidden(SLOW)
}

test.describe('Edit of a stop at 390 by 664', () => {
  test.describe.configure({ timeout: 90_000 })
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    isMobile,
    userAgent: devices['Pixel 7'].userAgent,
    serviceWorkers: 'block',
  })

  test.beforeEach(async ({ page }) => {
    await stubNetwork(page)
    await importSample(page)
    await expect.poll(() => placeOfLunch(page), SLOW).toEqual(LUNCH_AT)
    await page.getByRole('button', { name: 'Open all days' }).tap(SLOW)
    await openEditor(page, LUNCH)
  })

  test('a new name keeps the stop on the map', async ({ page }) => {
    const before = await stopsOnMap(page)
    await page.getByPlaceholder('Name of the stop').fill(NEW_NAME)
    await expect(page.getByText('the stop leaves the map')).toBeHidden()
    await save(page)

    await expect(page.getByText(NEW_NAME, { exact: true })).toBeVisible(SLOW)
    expect(await stopsOnMap(page)).toEqual(before)
    await page.reload()
    await expect.poll(() => placeOfLunch(page), SLOW).toEqual(LUNCH_AT)
  })

  test('another place says what happens and removes the old place', async ({
    page,
  }) => {
    await page.getByTestId('location-input').fill('Museum of the Sample')
    await expect(page.getByText('the stop leaves the map')).toBeVisible()
    await save(page)

    await expect.poll(() => placeOfLunch(page), SLOW).toBeUndefined()
    await openEditor(page, LUNCH)
    await expect(page.getByTestId('location-input')).toHaveValue(
      'Museum of the Sample',
    )
  })
})
