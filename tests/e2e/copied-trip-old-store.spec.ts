/**
 * Issue 176: some browsers refuse the older file store. A copied trip still imports
 * there, and the page names the tickets that are not on the device.
 */
import { expect, test, type Page } from '@playwright/test'
import { stubNetwork, uploadSample } from '@test/helpers/real-database'

// WebKit on Windows needs up to ten seconds to read the real database.
const SLOW = { timeout: 30_000 }

const withTicket = (name: string, text: string): string =>
  name === 'trip.trkip'
    ? text.replace(
        "    name: 'Flight to Lisbon'\n",
        `    name: 'Flight to Lisbon'
    attachments:
      - id: ticket
        kind: document
        filename: ticket.pdf
        mime_type: application/pdf
        file_path: sample-flight-out/ticket.pdf
        size_bytes: 3
        created_at: '2027-01-01T00:00:00.000Z'
`,
      )
    : text

const asCopy = (name: string, text: string): string =>
  withTicket(name, text)
    .replace(/^slug: .*$/m, 'slug: lisbon-again')
    .replace(/^name: .*$/m, 'name: Lisbon again')
    .replace(/^trip: .*$/m, 'trip: lisbon-again')

async function expectMissingTicket(page: Page): Promise<void> {
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Your trip is here.', SLOW)
  await expect(alert).toContainText('ticket.pdf')
}

test.describe('A browser that refuses the older file store', () => {
  test.describe.configure({ timeout: 90_000 })
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    serviceWorkers: 'block',
  })

  test('imports a copied trip and names the missing ticket', async ({
    page,
  }) => {
    await stubNetwork(page)
    // A private window of Firefox gives this error.
    await page.addInitScript(() => {
      Object.defineProperty(navigator.storage, 'getDirectory', {
        value: () =>
          Promise.reject(new DOMException('Refused', 'SecurityError')),
      })
    })
    await uploadSample(page, withTicket)
    await expectMissingTicket(page)

    await uploadSample(page, asCopy)
    await expectMissingTicket(page)
    await page.getByRole('button', { name: 'Open the trip' }).tap()
    await expect(page).toHaveURL(/\/trips\/lisbon-again/)
    await expect(page.getByText('Lisbon again').first()).toBeVisible(SLOW)
  })
})
