import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { sampleDevice } from '@test/helpers/backup-device'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'
import { isMobile } from '@test/helpers/is-mobile'

const LISBON = 'Europe/Lisbon'
const TODAY = /\/trips\/portugal-sample\/today$/
const MINUTE = 60_000

test.use({
  timezoneId: LISBON,
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile,
})

async function open(
  page: Page,
  path: string,
  date = '2027-05-14',
  time = '13:05',
): Promise<void> {
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.clock.install({ time: instantAt(date, time, LISBON) })
  await page.goto(path)
  await expect(page.getByRole('link', { name: 'Trips' })).toBeVisible()
}

/** The phone shows another app for some minutes. */
async function leaveFor(page: Page, minutes: number): Promise<void> {
  const show = (state: string) =>
    page.evaluate((visibility) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => visibility,
      })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
  await show('hidden')
  await page.clock.fastForward(minutes * MINUTE)
  await show('visible')
  // The app reads the trips first and changes the page a moment later. A test
  // that expects no change must not look before that.
  await new Promise((resolve) => setTimeout(resolve, 1000))
}

const tab = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name })

for (const [name, date] of [
  ['the day before the trip', '2027-05-09'],
  ['the last day', '2027-05-16'],
] as const) {
  test(`opens on Today on ${name}`, async ({ page }) => {
    await open(page, '/', date)
    await expect(page).toHaveURL(TODAY)
    await expect(tab(page, 'Today')).toHaveAttribute('aria-current', 'page')
  })
}

test('opens on the trips on the day after the trip', async ({ page }) => {
  await open(page, '/', '2027-05-17')
  await expect(page).toHaveURL(/\/$/)
  await expect(tab(page, 'Today')).toHaveCount(0)
})

test('never shows the trips first', async ({ page }) => {
  await page.addInitScript(() => {
    const seen = ((window as unknown as { seen: string[] }).seen = [])
    new MutationObserver(() => {
      if (document.querySelector('.trips-view'))
        (seen as string[]).push('trips')
    }).observe(document, { childList: true, subtree: true })
  })
  await open(page, '/')
  await expect(page).toHaveURL(TODAY)
  await expect(page.locator('.today__day')).toBeVisible()
  expect(
    await page.evaluate(() => (window as unknown as { seen: string[] }).seen),
  ).toEqual([])
})

test('a link to a booking still opens the booking', async ({ page }) => {
  const path = '/trips/portugal-sample/bookings/sample-hotel-porto'
  await open(page, path)
  await expect(page).toHaveURL(new RegExp(`${path}$`))
  await expect(tab(page, 'Today')).toBeVisible()
})

test('the person can leave Today, and the app does not pull them back', async ({
  page,
}) => {
  await open(page, '/')
  await expect(page).toHaveURL(TODAY)
  await tab(page, 'Trips').tap()
  await expect(page).toHaveURL(/\/$/)
  await leaveFor(page, 29)
  await expect(page).toHaveURL(/\/$/)
  await page.reload()
  await expect(tab(page, 'Trips')).toHaveAttribute('aria-current', 'page')
  await expect(page).toHaveURL(/\/$/)

  await tab(page, 'Today').tap()
  await expect(page).toHaveURL(TODAY)
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)
})

test('opens Today again after more than 30 minutes away', async ({ page }) => {
  await open(page, '/settings')
  await leaveFor(page, 31)
  await expect(page).toHaveURL(TODAY)
  await page.goBack()
  await expect(page).toHaveURL(/\/settings$/)
})

test('keeps an open form after a long time away', async ({ page }) => {
  await open(page, '/settings')
  await page.getByRole('button', { name: 'New trip or import' }).tap()
  await page.getByRole('button', { name: 'Start a new trip' }).tap()
  const name = page.getByRole('dialog').getByLabel('Name')
  await name.fill('Weekend in Porto')
  await leaveFor(page, 45)
  await expect(name).toHaveValue('Weekend in Porto')
  await expect(page).toHaveURL(/\/settings$/)
})

test('keeps the panel of the saved map, because a download can run in it', async ({
  page,
}) => {
  await open(page, '/trips/portugal-sample')
  await page.locator('button.reminder').tap()
  const panel = page.getByRole('dialog', { name: 'Map without a signal' })
  await expect(panel).toBeVisible()
  await leaveFor(page, 45)
  await expect(page).toHaveURL(/\/trips\/portugal-sample$/)
  await expect(panel).toBeVisible()
})

test('Plan opens the day of today in the full plan', async ({ page }) => {
  await open(page, '/')
  await page.getByRole('link', { name: 'Plan' }).tap()
  await expect(page).toHaveURL(/\/trips\/portugal-sample\?day=today$/)
  const stop = page
    .getByRole('region', { name: 'Plan and bookings' })
    .getByText('Check in at Sample House Porto')
    .first()
  await expect(stop).toBeInViewport()
})

test('Plan opens the trip sheet when it was almost closed', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'trkip:preferences',
      JSON.stringify({ sheetDetentByTrip: { 'portugal-sample': 'peek' } }),
    )
  })
  await open(page, '/')
  await page.getByRole('link', { name: 'Plan' }).tap()
  await expect(
    page
      .getByRole('region', { name: 'Plan and bookings' })
      .getByText('Check in at Sample House Porto')
      .first(),
  ).toBeInViewport()
})

test('Issue 546: Today is in the bar at the next load after a slow restore', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2027-05-13T12:00:00Z'))
  const { backup } = await sampleDevice()
  await page.goto('/settings')
  // The app writes its list of coming trips a moment after the start.
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem('tabiki:coming-trips')),
    )
    .toBe('[]')
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await backup.create()),
  })
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
  await page.goto('/trips/portugal-sample')
  await expect(page.getByRole('link', { name: 'Today' })).toBeVisible()
})
