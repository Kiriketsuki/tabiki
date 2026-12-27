import { test, expect } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'

async function backups() {
  const { sql, backup, files, records } = await sampleDevice()
  sql.exec(`
    DELETE FROM items WHERE day_id IN (SELECT id FROM days WHERE day_number > 4);
    UPDATE trips SET end_date='2027-05-23' WHERE id='portugal-sample';
    UPDATE trips SET name='Lisbon weekend' WHERE id='second';
  `)
  for (let day = 8; day <= 14; day++) {
    sql
      .prepare(
        "INSERT INTO days(id,trip_id,format_version,date,day_number) VALUES (?, 'portugal-sample','1.0',?,?)",
      )
      .run('extra' + day, '2027-05-' + (day + 9), day)
  }
  expect(records().items).toHaveLength(24)
  const earlier = await backup.create()
  sql.exec(`
    UPDATE trips SET name='Portugal by train' WHERE id='portugal-sample';
    UPDATE trips SET name='Lisbon by tram' WHERE id='second';
    UPDATE budget_plans SET total_amount=3000;
    INSERT INTO booking_attachments SELECT 'pass',booking_id,kind,'boarding-pass.pdf',mime_type,'sample-flight-out/pass.pdf',NULL,3,created_at FROM booking_attachments;
  `)
  files.set('sample-flight-out/pass.pdf', new Blob(['123']))
  for (let i = 0; i < 56; i++) {
    sql
      .prepare(
        "INSERT INTO items(id,day_id,type,name,sort_order) VALUES (?,?,'activity',?,?)",
      )
      .run(
        'stop' + i,
        'extra' + (8 + Math.floor(i / 8)),
        'Porto walk ' + (i + 1),
        i,
      )
  }
  expect(records().items).toHaveLength(80)
  return { earlier, current: await backup.create() }
}

test('an 80-stop restore keeps the attachment warning and both choices accessible on a phone', async ({
  page,
}) => {
  const { earlier, current } = await backups()
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/settings')
  const restore = async (bytes: Uint8Array) => {
    await expect(page.getByRole('button', { name: 'Restore' })).toBeEnabled()
    await page.getByLabel('Choose a backup').setInputFiles({
      name: 'sample.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(bytes),
    })
  }
  await restore(current)
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
  await restore(earlier)
  const dialog = page.getByRole('dialog')
  const keep = dialog.getByRole('button', { name: 'Keep my trip' })
  const replace = dialog.getByRole('button', {
    name: 'Replace with the backup',
  })
  const attachment = dialog.getByText('boarding-pass.pdf', { exact: true })
  const stops = dialog.getByRole('button', { name: /56 stops/ })
  await expect(dialog).toContainText('1 of 2')
  await expect(keep).toBeFocused()
  await expect(
    dialog.getByRole('heading', { name: 'You will lose' }),
  ).toBeVisible()
  await expect(stops).toContainText('and 53 more')
  await expect(stops).not.toContainText('Porto walk 56')
  await stops.click()
  await expect(stops).toContainText('Porto walk 56')
  await expect(attachment).not.toBeInViewport()
  await attachment.scrollIntoViewIfNeeded()
  await expect(attachment).toBeInViewport({ ratio: 1 })
  for (const action of [keep, replace]) {
    await expect(action).toBeInViewport({ ratio: 1 })
    expect((await action.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  }
  await expect(dialog).toContainText('Different on this device')
  await expect(dialog).toContainText('SGD 3,000')
  await expect(dialog).toContainText('SGD 2,500')
  await page.keyboard.press('Escape')
  await expect(dialog).toContainText('2 of 2')
  await expect(dialog).toContainText('Lisbon by tram')
  await page.mouse.click(4, 4)
  await expect(page.getByRole('status')).toContainText('restored no trips')
  await restore(current)
  await expect(page.getByRole('status')).toContainText('already match')
  await restore(earlier)
  await replace.click()
  await expect(dialog).toContainText('2 of 2')
  await expect(keep).toBeFocused()
  await keep.click()
  await expect(page.getByRole('status')).toContainText('restored one trip')
})
