import { expect, test, type Page } from '@playwright/test'
import { instantAt } from '@/shared/clock'
import { restoreTicket } from '@test/helpers/restore-ticket'

// The flight of the sample has the code EXAMPLE1 and one PDF ticket.
const TODAY = '/trips/portugal-sample/today'

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  timezoneId: 'Europe/Lisbon',
})

async function openToday(page: Page): Promise<void> {
  await restoreTicket(page, 'ticket.pdf')
  await page.clock.install({
    time: instantAt('2027-05-10', '09:00', 'Europe/Lisbon'),
  })
  await page.goto(TODAY)
  await expect(page.locator('.today-next')).toContainText('EXAMPLE1')
}

test('one tap opens the ticket beside its code, without a signal', async ({
  page,
  context,
  browserName,
}) => {
  await openToday(page)
  // WebKit on Windows loses the saved files of the app without a signal.
  if (browserName !== 'webkit') await context.setOffline(true)
  const next = page.locator('.today-next')
  const open = next.getByRole('button', { name: 'Open the ticket' })
  const copy = next.getByRole('button', { name: 'Copy the code EXAMPLE1' })
  await expect(open).toBeInViewport({ ratio: 1 })
  await expect(copy).toBeInViewport({ ratio: 1 })
  await expect(next.getByRole('link', { name: 'Open in Maps' })).toBeInViewport(
    { ratio: 1 },
  )

  await open.tap()
  const ticket = page.getByRole('dialog', { name: 'ticket.pdf' })
  const middle = () =>
    ticket
      .locator('canvas')
      .evaluate((canvas: HTMLCanvasElement) =>
        Array.from(
          canvas
            .getContext('2d')!
            .getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data,
        ),
      )
  // The first page of the sample ticket is red.
  await expect.poll(middle).toEqual([255, 0, 0, 255])

  await ticket.getByRole('button', { name: 'Close' }).tap()
  await expect(ticket).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(TODAY + '$'))
  await expect(open).toBeFocused()
})

test('the ticket stays open when the page goes to the next stop', async ({
  page,
}) => {
  await openToday(page)
  // The flight lands at 09:10. From 09:25 on, the metro is the next stop.
  await page.clock.setSystemTime(
    instantAt('2027-05-10', '09:20', 'Europe/Lisbon'),
  )
  await page.clock.runFor(60_000)
  const name = page.locator('.today-next__name')
  await expect(name).toHaveText('Arrive in Lisbon on EX101')
  await page
    .locator('.today-next')
    .getByRole('button', { name: 'Open the ticket' })
    .tap()
  const ticket = page.getByRole('dialog', { name: 'ticket.pdf' })
  await expect(ticket.locator('canvas')).toBeVisible()

  await page.clock.setSystemTime(
    instantAt('2027-05-10', '09:40', 'Europe/Lisbon'),
  )
  await page.clock.runFor(60_000)
  await expect(name).toHaveText('Metro to the hotel')
  await expect(ticket.locator('canvas')).toBeVisible()
  await ticket.getByRole('button', { name: 'Close' }).tap()
  await expect(ticket).toHaveCount(0)
  await expect(
    page.locator('.today-next a, .today-next button').first(),
  ).toBeFocused()
})

test('a ticket from the window of a stop leads back to that window', async ({
  page,
}) => {
  await openToday(page)
  await page.locator('.today-current').first().tap()
  const stop = page.getByRole('dialog', { name: 'Flight to Lisbon' })
  await stop.getByRole('button', { name: 'Open the ticket' }).tap()
  const ticket = page.getByRole('dialog', { name: 'ticket.pdf' })
  await expect(ticket.locator('canvas')).toBeVisible()
  await ticket.getByRole('button', { name: 'Close' }).tap()
  await expect(stop).toBeVisible()
})

test('Undo after a skip waits for the next tap on the page', async ({
  page,
}) => {
  await openToday(page)
  const name = await page.locator('.today-next__name').textContent()
  await page.locator('.today-next').getByRole('button', { name: 'Skip' }).tap()
  const undo = page.locator('.today-bar').getByRole('button', { name: 'Undo' })
  await expect(undo).toBeVisible()
  await page.clock.runFor(60_000)
  await undo.tap()
  await expect(page.locator('.today-next__name')).toHaveText(name ?? '')
})
