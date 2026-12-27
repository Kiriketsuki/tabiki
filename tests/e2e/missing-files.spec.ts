import { expect, test, type Page } from '@playwright/test'
import { stubNetwork, uploadSample } from '@test/helpers/real-database'

// Issue 147: a trip file holds the names of the tickets, but not the tickets.

const attachment = (id: string, picture = ''): string =>
  `      - id: ${id}
        kind: document
        filename: ${id}.pdf
        mime_type: application/pdf
        file_path: sample-flight-out/${id}.pdf${picture}
        size_bytes: 3
`

const addTickets = (name: string, text: string): string =>
  name === 'trip.trkip'
    ? text.replace(
        /^ {2}- id: sample-flight-out\n/m,
        (line) =>
          `${line}    attachments:\n${attachment('ticket', '\n        thumbnail_path: sample-flight-out/small.png')}${attachment('seat')}`,
      )
    : text

test.describe('Tickets that are not on this device', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true })
  test.describe.configure({ timeout: 60_000 })
  test.beforeEach(({ page }) => stubNetwork(page))

  async function readMessage(page: Page): Promise<void> {
    const message = page.getByRole('alert')
    await expect(message).toContainText('2 files are not on this device.')
    await expect(message).toContainText('ticket.pdf')
    await expect(message).toContainText('seat.pdf')
    await expect(message).not.toContainText('small.png')
    await expect(page).toHaveURL(/\/import/)
    await message.getByRole('button', { name: 'Open the trip' }).tap()
    await page.waitForURL(/\/trips\/portugal/)
  }

  test('the import and the merge name them, until the person goes on', async ({
    page,
  }) => {
    await uploadSample(page, addTickets)
    await readMessage(page)

    await uploadSample(page, addTickets)
    await page
      .getByRole('button', { name: /apply merge|save this trip/i })
      .tap()
    await readMessage(page)
  })

  test('a trip without tickets opens at once', async ({ page }) => {
    await uploadSample(page)
    await page.waitForURL(/\/trips\/portugal/)
  })
})
