/** Issue 238: a traveller at the entrance adds the missing code or the ticket. */
import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { sampleTrip, seedOf } from '@test/helpers/sample-trip'
import { installSeededDb } from '@test/helpers/seeded-db'
import { isMobile } from '@test/helpers/is-mobile'

const LISBON = 'Europe/Lisbon'
const ADD = 'Booked. Add the code or the ticket.'

test.use({
  timezoneId: LISBON,
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile,
  serviceWorkers: 'block',
})

/** At 09:05 on day 3, the next stop is Pena Palace. It only has the mark. */
async function openToday(page: Page): Promise<void> {
  await page.route(/^https:/, (route) => route.abort())
  await installSeededDb(page, seedOf(sampleTrip()))
  await page.clock.install({ time: instantAt('2027-05-12', '09:05', LISBON) })
  await page.goto('/trips/portugal-sample/today')
  await page.getByRole('link', { name: ADD }).tap()
  await expect(page.getByRole('heading', { name: 'Pena Palace' })).toBeVisible()
}

const backToToday = (page: Page) =>
  page.getByRole('link', { name: 'Back to Today' }).tap()

test('a tap leads to the field for the code, and Today shows the code', async ({
  page,
}) => {
  await openToday(page)
  const field = page.getByLabel('Booking code')
  await expect(field).toBeFocused()
  await field.fill(' made-up-7 ')
  await page.getByRole('button', { name: 'Save code' }).tap()
  await expect(field).toHaveCount(0)
  await expect(page.getByText('made-up-7')).toBeVisible()

  await backToToday(page)
  await expect(page.getByText('made-up-7')).toBeVisible()
  await expect(page.getByText(ADD)).toHaveCount(0)
})

test('a ticket is enough, and a typed code stays while the file saves', async ({
  page,
}) => {
  await openToday(page)
  const field = page.getByLabel('Booking code')
  await field.fill('HALF')
  await expect(page.getByRole('button', { name: 'Add a file' })).toBeInViewport(
    { ratio: 1 },
  )
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'made-up-ticket.png',
      mimeType: 'image/png',
      buffer: Buffer.from('made-up picture'),
    })
  await expect(
    page.getByRole('button', { name: 'Open made-up-ticket.png' }),
  ).toBeVisible()
  await expect(field).toHaveValue('HALF')

  await backToToday(page)
  // The half code is no booking code yet, so the app asks about it.
  await page.getByRole('button', { name: 'Leave', exact: true }).tap()
  await page.getByRole('link', { name: 'See the booking' }).tap()
  await expect(
    page.getByRole('button', { name: 'Open made-up-ticket.png' }),
  ).toBeInViewport({ ratio: 1 })
  // The second visit finds the booking of the first one.
  await expect(page.getByText('1 stop', { exact: true })).toBeVisible()
})

test('a file that is too large leaves no booking behind', async ({ page }) => {
  await openToday(page)
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'large.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.alloc(25 * 1024 * 1024 + 1),
    })
  await expect(page.getByRole('alert')).toHaveText(
    'Choose a file of 25 MB or less.',
  )
  await backToToday(page)
  await expect(page.getByRole('link', { name: ADD })).toBeVisible()
})
