import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'

// Both synthetic PDFs have a red rectangle on page one and a blue one on page two.
// The locked copy has the password "sample".
export async function restoreTicket(
  page: Page,
  name: string,
  code?: string,
  origin = '',
): Promise<void> {
  await page.goto(origin + '/settings')
  await restoreTicketHere(page, name, code)
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await viewerIsKept(page)
}

/** Restores the ticket on the open page of the settings. */
export async function restoreTicketHere(
  page: Page,
  name: string,
  code = 'EXAMPLE1',
): Promise<void> {
  const { backup, files, sql } = await sampleDevice()
  const bytes = readFileSync('tests/fixtures/' + name)
  files.set(
    'sample-flight-out/ticket.pdf',
    new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
  )
  sql
    .prepare('UPDATE booking_attachments SET size_bytes = ? WHERE id = ?')
    .run(bytes.length, 'file')
  sql
    .prepare(
      'UPDATE bookings SET confirmation_code = ? WHERE confirmation_code = ?',
    )
    .run(code, 'EXAMPLE1')
  await expect(page.getByRole('button', { name: 'Restore' })).toBeEnabled()
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await backup.create()),
  })
  await expect(
    page.getByRole('status').filter({ hasText: 'restored 2 trips' }),
  ).toBeVisible()
}

/** The names of the PDF viewer files that the phone keeps. */
export const keptViewer = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    // Opening a cache makes it, and the app must not see a new one.
    if (!(await caches.has('tabiki-pdf-viewer'))) return []
    const keys = await (await caches.open('tabiki-pdf-viewer')).keys()
    return keys.map(({ url }) => new URL(url).pathname).sort()
  })

/** The phone loads the viewer with its first PDF, and that takes a moment. */
export async function viewerIsKept(page: Page): Promise<void> {
  await expect
    .poll(async () => (await keptViewer(page)).length, { timeout: 30_000 })
    .toBe(2)
}
