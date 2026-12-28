/** Issue 211: the search asks for the part of the map that the person sees. */
import { PLACE_SERVER, stubPlaceServer } from '@test/helpers/place-server'
import { isMobile } from '@test/helpers/is-mobile'
import { devices } from '@playwright/test'
import { expect, test } from './fixtures'

const VIEW = { center: [139.77, 35.71], zoom: 13, bearing: 0, pitch: 0 }
const UENO = {
  lat: 35.71,
  lon: 139.77,
  tags: { name: '上野', 'name:en': 'Ueno', railway: 'station' },
}
const FAR_AWAY = { lat: 38.71, lon: -9.14, tags: { name: 'Far away' } }

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile,
  userAgent: devices['Pixel 7'].userAgent,
  // In WebKit, a request passes the service worker and misses the made-up answer.
  serviceWorkers: 'block',
})

test('a search says what is wrong, and a later try finds the place', async ({
  seededPage: page,
}) => {
  await page.addInitScript(
    (view) =>
      localStorage.setItem(
        'trkip:map:viewport:japan-2026',
        JSON.stringify(view),
      ),
    VIEW,
  )
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
  await page.route(PLACE_SERVER, (route) => route.fulfill({ status: 504 }))
  await page.goto('/trips/japan-2026')
  await page.getByRole('button', { name: 'Find a place' }).tap()
  const tools = page.getByRole('region', { name: 'Find a place' })
  await tools.getByLabel('Search', { exact: true }).fill('Ueno')
  await tools.getByRole('button', { name: 'Search', exact: true }).tap()
  await expect(tools.getByRole('alert')).toHaveText('The search did not work.')
  await expect(tools.getByText('No places found.')).toHaveCount(0)

  await page.context().setOffline(true)
  await tools.getByRole('button', { name: 'Try again' }).tap()
  await expect(tools.getByRole('alert')).toHaveText(
    'The search needs a signal.',
  )
  await page.context().setOffline(false)

  await page.unroute(PLACE_SERVER)
  await stubPlaceServer(page, [FAR_AWAY, UENO])
  await tools.getByRole('button', { name: 'Try again' }).tap()

  await expect(
    tools.getByRole('button', { name: /Ueno \(上野\)/ }),
  ).toBeVisible()
  await expect(tools.getByText('1 place', { exact: true })).toBeVisible()
  await expect(
    tools.getByRole('link', { name: 'Fix the map' }),
  ).toHaveAttribute('href', 'https://www.openstreetmap.org/fixthemap')
  await expect(tools.getByRole('alert')).toHaveCount(0)
})
