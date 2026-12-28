import { expect, test, type Page } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'
import { isMobile } from '@test/helpers/is-mobile'

test.use({
  viewport: { width: 320, height: 664 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

const TRIP = '/trips/portugal-sample'
const PLACES: [string, number, (page: Page) => Promise<unknown>][] = [
  ['Settings', 1, (page) => page.goto('/settings')],
  [
    'Edit trip',
    1,
    async (page) => {
      await page.goto(TRIP)
      await page.getByRole('button', { name: 'Edit Portugal Sample' }).tap()
    },
  ],
  [
    'the form of a stop',
    2,
    async (page) => {
      await page.goto(TRIP)
      await page.getByRole('button', { name: /^Day 1/ }).tap()
      await page.locator('[data-item-id]').first().tap()
      await page.getByRole('button', { name: 'Edit', exact: true }).tap()
    },
  ],
  [
    'the form of a budget',
    6,
    async (page) => {
      await page.goto(`${TRIP}?sheet=budget`)
      await page.getByRole('button', { name: 'Set up budget' }).tap()
    },
  ],
  [
    'the test of a travel day',
    2,
    async (page) => {
      await page.goto('/settings')
      await page.getByRole('button', { name: 'Choose a day' }).tap()
    },
  ],
  ['the form of a booking', 2, (page) => page.goto(`${TRIP}/bookings/new`)],
  [
    'the search on the map',
    1,
    async (page) => {
      await page.goto(TRIP)
      await page.getByRole('button', { name: 'Find a place' }).tap()
    },
  ],
]

// Issue 397: WebKit draws its own grey box around a field that keeps its look.
for (const [name, count, open] of PLACES) {
  test(`each choice field stands on the paper in ${name}`, async ({ page }) => {
    await stubNetwork(page)
    await importSample(page)
    await open(page)
    const fields = name.startsWith('the test')
      ? page.getByRole('dialog').locator('select:visible')
      : page.locator('select:visible')
    await expect(fields).toHaveCount(count)
    for (const field of await fields.all()) {
      await expect(field).toHaveCSS('appearance', 'none')
      await expect(field).toHaveCSS('border-radius', '0px')
      await expect(field).toHaveCSS('background-image', /linear-gradient/)
      await expect
        .poll(async () => (await field.boundingBox())?.height)
        .toBeGreaterThanOrEqual(48)
      const box = (await field.boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(320)
    }
  })
}
