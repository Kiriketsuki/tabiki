import { devices, expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import {
  changeItem,
  sampleTrip,
  seedOf,
  withNotes,
} from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'
import { isMobile } from '@test/helpers/is-mobile'

const LISBON = 'Europe/Lisbon'
const TAP_TARGET = 44
const sample = sampleTrip()
const NOTE = 'Ticket order 4711\nThe museum closes on Mondays.'

async function open(
  page: Page,
  date: string,
  time: string,
  trip: MappedEntities = sample,
): Promise<void> {
  await installSeededDb(page, seedOf(trip))
  await page.clock.install({ time: instantAt(date, time, LISBON) })
  await page.goto('/trips/portugal-sample/today')
  await expect(page.locator('.today__day')).toBeVisible()
}

const checkInPorto = (page: Page, trip?: MappedEntities) =>
  open(page, '2027-05-14', '13:05', trip)
const maps = (page: Page) => page.getByRole('link', { name: 'Open in Maps' })

test.use({ timezoneId: LISBON, hasTouch: true, isMobile })

for (const viewport of [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
]) {
  test.describe(`Today at ${viewport.width} by ${viewport.height}`, () => {
    test.use({ viewport })

    test('the next stop and its buttons need no scroll', async ({ page }) => {
      await checkInPorto(page, withNotes(sample, '2027-05-14', NOTE))
      const controls = [
        page.getByRole('heading', { name: 'Check in at Sample House Porto' }),
        page.getByText('Rua do Exemplo 12, Porto'),
        page.getByText('EXAMPLE3', { exact: true }),
        maps(page),
        page.getByRole('button', { name: 'Notes for today' }),
      ]
      for (const control of controls) {
        await expect(control).toBeInViewport({ ratio: 1 })
      }
    })

    test('every control has 44 px and nothing is wider than the phone', async ({
      page,
    }) => {
      await checkInPorto(page, withNotes(sample, '2027-05-14', NOTE))
      // The credits of the map are links inside small print, as on the other maps.
      const controls = page.locator('.today :is(a:not(.map-credits a), button)')
      for (const control of await controls.all()) {
        const box = await control.boundingBox()
        const name = await control.innerText()
        expect(box?.width, name).toBeGreaterThanOrEqual(TAP_TARGET)
        expect(box?.height, name).toBeGreaterThanOrEqual(TAP_TARGET)
      }
      const width = await page
        .locator('.app-shell__content')
        .evaluate((element) => element.scrollWidth)
      expect(width).toBeLessThanOrEqual(viewport.width)
    })
  })
}

for (const [phone, userAgent, link] of [
  [
    'an iPhone',
    devices['iPhone 14'].userAgent,
    'https://maps.apple.com/place?coordinate=41.1462,-8.6119&name=Sample%20House%20Porto',
  ],
  [
    'an Android phone',
    devices['Pixel 7'].userAgent,
    'geo:0,0?q=41.1462,-8.6119(Sample%20House%20Porto)',
  ],
  [
    'a computer',
    devices['Desktop Chrome'].userAgent,
    'https://www.google.com/maps/search/?api=1&query=41.1462,-8.6119',
  ],
] as const) {
  test.describe(`Open in Maps on ${phone}`, () => {
    test.use({ userAgent })

    test('has its own link', async ({ page }) => {
      await checkInPorto(page)
      await expect(maps(page)).toHaveAttribute('href', link)
    })
  })
}

test.describe('Today', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('copies the code', async ({ page, context, browserName }) => {
    // Only Chromium has these permissions. The others copy after a tap.
    const isChromium = browserName === 'chromium'
    if (isChromium)
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await checkInPorto(page)
    await page.getByRole('button', { name: 'Copy the code EXAMPLE3' }).tap()
    await expect(page.getByText('Code copied.')).toBeVisible()
    if (isChromium)
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        'EXAMPLE3',
      )
  })

  test('shows the notes with their line breaks', async ({ page }) => {
    await checkInPorto(page, withNotes(sample, '2027-05-14', NOTE))
    await page.getByRole('button', { name: 'Notes for today' }).tap()
    const sheet = page.getByRole('dialog', { name: 'Notes for today' })
    expect(await sheet.locator('.today-sheet__notes').innerText()).toBe(NOTE)
    await sheet.getByRole('button', { name: 'Close' }).tap()
    await expect(sheet).toHaveCount(0)
  })

  test('has no Notes button on a day without notes', async ({ page }) => {
    await checkInPorto(page)
    await expect(maps(page)).toBeVisible()
    await expect(page.getByRole('button', { name: /^Notes/ })).toHaveCount(0)
  })

  test('opens a stop of the list with its place', async ({ page }) => {
    await checkInPorto(page)
    await page.getByRole('button', { name: /Climb the Clérigos Tower/ }).tap()
    const sheet = page.getByRole('dialog', {
      name: 'Climb the Clérigos Tower',
    })
    await expect(sheet.getByText('15:00 to 16:00')).toBeVisible()
    await expect(
      sheet.getByText('Clérigos Tower', { exact: true }),
    ).toBeVisible()
    await expect(
      sheet.getByRole('link', { name: 'Open in Maps' }),
    ).toBeVisible()
  })

  test('opens the current stop from the line at the top', async ({ page }) => {
    await open(page, '2027-05-10', '11:25')
    await page.getByRole('button', { name: /^Now, until 11:30/ }).tap()
    const sheet = page.getByRole('dialog', {
      name: 'Leave bags at Sample House Lisbon',
    })
    await expect(sheet.getByText('Rua do Exemplo 5, Lisbon')).toBeVisible()
    await expect(sheet.getByText('EXAMPLE2', { exact: true })).toBeVisible()
  })

  test('has no Maps button for a stop without a place', async ({ page }) => {
    await checkInPorto(
      page,
      changeItem(sample, 'checkin-porto', {
        location: undefined,
        type: 'activity',
      }),
    )
    await expect(page.getByText('No place saved.')).toBeVisible()
    await expect(maps(page)).toHaveCount(0)
  })

  test('leads to the plan and to the booking of a flight', async ({ page }) => {
    await open(page, '2027-05-09', '12:00')
    await expect(page.getByRole('link', { name: 'Plan' })).toHaveAttribute(
      'href',
      '/trips/portugal-sample?day=today',
    )
    await expect(
      page.getByRole('link', { name: 'Open the booking' }),
    ).toHaveAttribute(
      'href',
      '/trips/portugal-sample/bookings/sample-flight-out',
    )
  })

  test('says so when the trip is not on the phone', async ({ page }) => {
    await installSeededDb(page, seedOf(sample))
    await page.goto('/trips/no-such-trip/today')
    await expect(page.getByRole('alert')).toContainText(
      'This trip did not open',
    )
    await expect(
      page.getByRole('link', { name: 'See all trips' }),
    ).toBeVisible()
  })
})

test.describe('Today on a phone with the time of Singapore', () => {
  test.use({ timezoneId: 'Asia/Singapore' })

  test('shows the time of the place and both clocks', async ({ page }) => {
    await checkInPorto(page)
    await expect(page.getByText('Next, in 25 min')).toBeVisible()
    await expect(
      page.getByText('Local time is 13:05. Your phone says 20:05.'),
    ).toBeVisible()
  })
})
