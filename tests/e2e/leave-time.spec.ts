import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { importSample, stubNetwork } from '@test/helpers/real-database'

// Issue 278. The way on foot is made up: 14 minutes from the lunch to the museum.
const WALKS = [
  {
    from: { lat: 38.6975, lng: -9.2033 },
    to: { lat: 38.6959, lng: -9.1948 },
    seconds: 840,
    meters: 1050,
  },
]

test.use({
  viewport: { width: 320, height: 568 },
  hasTouch: true,
  serviceWorkers: 'block',
  timezoneId: 'Europe/Lisbon',
})

/** Opens Today at 14:05, during the lunch. Returns the hosts that the page asked. */
async function openToday(
  page: Page,
  walks: readonly unknown[],
): Promise<readonly string[]> {
  const hosts: string[] = []
  page.on('request', (request) => hosts.push(new URL(request.url()).hostname))
  await stubNetwork(page)
  await importSample(page)
  await page.evaluate(
    (saved) =>
      localStorage.setItem(
        'tabiki:walks:portugal-sample',
        JSON.stringify(saved),
      ),
    walks,
  )
  await page.clock.install({
    time: instantAt('2027-05-11', '14:05', 'Europe/Lisbon'),
  })
  await page.goto('/trips/portugal-sample/today')
  await expect(page.getByRole('heading', { name: 'MAAT museum' })).toBeVisible()
  return hosts
}

const line = (page: Page) => page.locator('.today-leave')

test('says when to leave, above the button for the maps', async ({ page }) => {
  await openToday(page, WALKS)
  await expect(line(page)).toHaveText(
    /About 15 min on foot from Pastéis de Belém\.\s+Leave by 14:25\./,
  )
  const maps = page.getByRole('link', { name: 'Open in Maps' })
  await expect(maps).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('link', { name: 'Fix the map' })).toHaveAttribute(
    'href',
    'https://www.openstreetmap.org/fixthemap',
  )
  const text = await line(page).boundingBox()
  const button = await maps.boundingBox()
  expect((text?.y ?? 0) + (text?.height ?? 0)).toBeLessThanOrEqual(
    button?.y ?? 0,
  )
})

test('counts from the new time after "Later"', async ({ page }) => {
  await openToday(page, WALKS)
  const next = page.locator('.today-next')
  await next.getByRole('button', { name: 'Later' }).tap()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'Save new times' }).tap()
  await expect(line(page)).toContainText('Leave by 14:55.')
})

test('without a saved way it says nothing and asks no route server', async ({
  page,
}) => {
  const hosts = await openToday(page, [])
  await expect(line(page)).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Fix the map' })).toHaveCount(0)
  expect(hosts.filter((host) => host.includes('valhalla'))).toEqual([])
})
