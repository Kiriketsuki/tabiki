/**
 * Issue 188: each screen and window has names and roles for a screen reader.
 * All screens of one theme share a test, so that the run stays short.
 */
import AxeBuilder from '@axe-core/playwright'
import { test, expect, type Page } from '@playwright/test'
import { importSample, stubNetwork } from '@test/helpers/real-database'

test.use({
  viewport: { width: 390, height: 664 },
  serviceWorkers: 'block',
  reducedMotion: 'reduce',
})

const TRIP = '/trips/portugal-sample'

const openStop = async (page: Page) => {
  await page.goto(TRIP)
  await page.getByRole('button', { name: 'Open all days' }).click()
  await page.getByRole('button', { name: /Arrive in Lisbon on EX101/ }).click()
  await page.getByRole('dialog').waitFor()
}

const SCREENS: [string, (page: Page) => Promise<unknown>][] = [
  ['trips', (page) => page.goto('/')],
  ['settings', (page) => page.goto('/settings')],
  ['import', (page) => page.goto('/import')],
  [
    'trip builder',
    async (page) => {
      await page.goto('/import')
      await page.getByRole('button', { name: 'New', exact: true }).click()
    },
  ],
  ['plan', (page) => page.goto(TRIP)],
  ['bookings', (page) => page.goto(TRIP + '?sheet=bookings')],
  ['budget', (page) => page.goto(TRIP + '?sheet=budget')],
  ['stop window', openStop],
  [
    'stop editor',
    async (page) => {
      await openStop(page)
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Edit', exact: true })
        .click()
    },
  ],
  [
    'booking',
    async (page) => {
      await page.goto(TRIP + '?sheet=bookings')
      await page.locator('.bookings-tab__row').first().click()
      // The trip page has a first heading too, so wait for the address.
      await page.waitForURL(/\/bookings\/[^/?]+$/)
      await page.getByRole('button', { name: 'Edit' }).first().waitFor()
    },
  ],
  ['today', (page) => page.goto(TRIP + '/today')],
]

/**
 * Left out on purpose. The new look (#198) sets the colours, and the other
 * rule reads the hidden letters of the compass and the map as shown text.
 */
const LATER = ['color-contrast', 'label-content-name-mismatch']

for (const theme of ['light', 'dark'] as const) {
  test(`no screen has a serious fault, ${theme}`, async ({ page }) => {
    test.setTimeout(60_000)
    await page.emulateMedia({ colorScheme: theme })
    await stubNetwork(page)
    await page.clock.setFixedTime(new Date('2027-05-12T10:00:00Z'))
    await importSample(page)

    const faults: string[] = []
    for (const [name, open] of SCREENS) {
      await open(page)
      await page.waitForTimeout(300)
      const { violations } = await new AxeBuilder({ page })
        .exclude('.maplibregl-canvas')
        .disableRules(LATER)
        .analyze()
      for (const found of violations) {
        if (found.impact !== 'serious' && found.impact !== 'critical') continue
        const where = found.nodes.slice(0, 3).map((n) => n.target.join(' '))
        faults.push(`${name}: ${found.id} at ${where.join(', ')}`)
      }
    }

    expect(faults).toEqual([])
  })
}
