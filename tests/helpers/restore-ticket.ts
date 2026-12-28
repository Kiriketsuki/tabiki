import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'

// Both synthetic PDFs have a red rectangle on page one and a blue one on page two.
// The locked copy has the password "sample".
export async function restoreTicket(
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
  await page.goto('/settings')
  await expect(page.getByRole('button', { name: 'Restore' })).toBeEnabled()
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await backup.create()),
  })
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
}
