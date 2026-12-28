/**
 * Issue 188: each screen and window has names and roles for a screen reader.
 * All screens of one theme share a test, so that the run stays short.
 */
import { test, expect, type Page } from '@playwright/test'
import { seriousFaults } from '@test/helpers/accessibility'
import {
  importSample,
  previewSample,
  stubNetwork,
} from '@test/helpers/real-database'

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
    'import of a text',
    async (page) => {
      await page.goto('/import')
      await page.getByRole('button', { name: 'Text', exact: true }).click()
    },
  ],
  ['import preview', previewSample],
  [
    'comparison',
    async (page) => {
      await previewSample(page, (_name, text) =>
        text.replaceAll('Arrive in Lisbon', 'Land in Lisbon'),
      )
      await page.getByRole('button', { name: 'Import', exact: true }).click()
      await page.waitForTimeout(1500)
    },
  ],
  ['plan', (page) => page.goto(TRIP)],
  ['bookings', (page) => page.goto(TRIP + '?sheet=bookings')],
  ['budget', (page) => page.goto(TRIP + '?sheet=budget')],
  [
    'budget form',
    async (page) => {
      await page.goto(TRIP + '?sheet=budget')
      await page
        .getByRole('tabpanel')
        .getByRole('button', { name: /budget/i })
        .first()
        .click()
      await page.getByRole('button', { name: 'Cancel' }).waitFor()
    },
  ],
  [
    'booking form',
    async (page) => {
      await page.goto(TRIP + '/bookings/new')
      await page.getByRole('button', { name: 'Save' }).first().waitFor()
    },
  ],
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
  // The search of the map stays open for the session, so it comes last.
  [
    'map tools',
    async (page) => {
      await page.goto(TRIP)
      await page.getByRole('button', { name: 'Find a place' }).click()
    },
  ],
]

for (const theme of ['light', 'dark'] as const) {
  test(`no screen has a serious fault, ${theme}`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ colorScheme: theme })
    await stubNetwork(page)
    await page.clock.setFixedTime(new Date('2027-05-12T10:00:00Z'))
    await importSample(page)

    const faults: string[] = []
    for (const [name, open] of SCREENS) {
      await open(page)
      await page.waitForTimeout(300)
      faults.push(...(await seriousFaults(page, name)))
    }

    expect(faults).toEqual([])
  })
}
