/**
 * Issue 509: a person at the airport looks at the plan. One tap in the window of the
 * flight opens its ticket, as on Today.
 */
import { expect, test, type Page } from '@playwright/test'
import { bookingAttachmentToRow } from '@/domains/booking/mappers/row-fns'
import { instantAt } from '@/shared/clock'
import {
  flightTrip,
  groupSeed,
  plannerSeed,
  SHARED_ID,
} from '@test/helpers/flight-trip'
import { restoreTicket } from '@test/helpers/restore-ticket'
import { installSeededDb } from '@test/helpers/seeded-db'

const PLAN = '/trips/portugal-sample'
const STOP = 'Arrive in Lisbon on EX101'

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  timezoneId: 'Europe/Lisbon',
})

/** A new address loads a new page, and a step back leaves it. So a tap leads here. */
async function openStop(page: Page, plan = PLAN) {
  await page.clock.install({
    time: instantAt('2027-05-10', '08:00', 'Europe/Lisbon'),
  })
  await page.goto(plan + '/today')
  await page.getByRole('link', { name: 'Plan', exact: true }).tap()
  await page.locator('[data-item-id="arrive-lisbon"]').tap()
  const stop = page.getByRole('dialog', { name: STOP })
  await expect(stop.getByText('EXAMPLE1', { exact: true })).toBeVisible()
  return stop
}

test('one tap opens the ticket without a signal, and each way back leads to the stop', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000)
  await restoreTicket(page, 'ticket.pdf')
  const stop = await openStop(page)
  const address = page.url()
  await context.setOffline(true)

  const open = stop.getByRole('button', { name: 'Open the ticket' })
  const ticket = page.getByRole('dialog', { name: 'ticket.pdf' })
  const ways = {
    close: () => ticket.getByRole('button', { name: 'Close' }).tap(),
    escape: () => page.keyboard.press('Escape'),
    'step back': () => page.evaluate(() => history.back()),
  }
  for (const [way, goBack] of Object.entries(ways))
    await test.step(way, async () => {
      await open.tap()
      // The first page of the sample ticket is red, and nothing lies above it.
      await expect
        .poll(() =>
          ticket.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
            const { x, y, width, height } = canvas.getBoundingClientRect()
            const hit = document.elementFromPoint(
              x + width / 2,
              Math.min(y + height / 2, innerHeight - 1),
            )
            const color = canvas
              .getContext('2d')!
              .getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data
            return [hit === canvas, ...color]
          }),
        )
        .toEqual([true, 255, 0, 0, 255])
      await goBack()
      await expect(ticket).toHaveCount(0)
      await expect(stop).toBeVisible()
      await expect(open).toBeFocused()
      await expect(page).toHaveURL(address)
    })

  await stop.getByRole('button', { name: 'Close' }).tap()
  await expect(stop).toHaveCount(0)
})

test.describe('from a made-up phone', () => {
  test.use({ serviceWorkers: 'block' })

  test('two tickets lead to the booking and back to the plan', async ({
    page,
  }) => {
    const seed = plannerSeed(flightTrip())
    const [first] = seed.booking_attachments!
    const second = bookingAttachmentToRow({
      id: 'seat',
      booking_id: 'sample-flight-out',
      kind: 'document',
      filename: 'seat.pdf',
      mime_type: 'application/pdf',
      file_path: 'sample-flight-out/seat.pdf',
      size_bytes: 10,
      created_at: '',
    })
    await installSeededDb(page, {
      ...seed,
      booking_attachments: [first, second],
    })
    const stop = await openStop(page)
    await stop.getByRole('link', { name: 'Open the tickets (2)' }).tap()
    await expect(page.locator('[data-file-row]')).toHaveText([
      /ticket\.pdf/,
      /seat\.pdf/,
    ])
    await page.getByRole('link', { name: 'Back to the plan' }).tap()
    await expect(page).toHaveURL(/portugal-sample\?stop=arrive-lisbon$/)
  })

  test('a friend sees the code and no ticket', async ({ page }) => {
    await installSeededDb(page, groupSeed(flightTrip(), true))
    const stop = await openStop(page, `/trips/${SHARED_ID}`)
    await expect(stop.getByText(/Open the ticket/)).toHaveCount(0)
  })
})
