import { test, expect, type Page } from '@playwright/test'
import { sampleDevice, wrongDate } from '@test/helpers/backup-device'
import { stubNetwork } from '@test/helpers/real-database'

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

async function restore(page: Page, bytes: Uint8Array) {
  await expect(page.getByRole('button', { name: 'Restore' })).toBeEnabled()
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(bytes),
  })
}

test('a wrong date leaves Settings open for another backup', async ({
  page,
  browserName,
}) => {
  const { backup, sql } = await sampleDevice()
  const archive = await backup.create()
  sql.close()
  await page.setViewportSize({ width: 390, height: 664 })
  await stubNetwork(page)
  await page.goto('/settings')
  await restore(page, await wrongDate(archive))
  const section = page.getByRole('region', { name: 'Backup', exact: true })
  await expect(
    section.locator('[role="alert"], [role="status"]').first(),
  ).toBeVisible()
  await page.screenshot({ path: `pictures/backup-date-${browserName}.png` })
  await expect(section.getByRole('alert')).toHaveText(
    'A trip in this backup has a wrong date. Nothing changed on this device.',
  )
  await restore(page, archive)
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
})

test('restore names the edits and skips the date and the exchange rates', async ({
  page,
}) => {
  const { backup, sql } = await sampleDevice()
  try {
    await page.goto('/settings')
    await restore(page, await backup.create())
    await expect(page.getByRole('status')).toContainText('restored 2 trips')
    sql.exec("UPDATE exchange_rate_cache SET rate=1.5, fetched_at='2027-01-03'")
    await restore(page, await backup.create())
    await expect(page.getByRole('status')).toContainText('already match')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    sql.exec(`
      UPDATE items SET cost_amount=2050 WHERE id='lunch-market';
      UPDATE bookings SET notes='Check in' WHERE id='sample-flight-out';
      UPDATE exchange_rate_cache SET rate=1.6, fetched_at='2027-01-04';
    `)
    await restore(page, await backup.create())
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Lunch at the food market')
    await expect(dialog).toContainText('Flight to Lisbon')
    await expect(dialog).not.toContainText('Trip details')
    const replace = dialog.getByRole('button', {
      name: 'Replace with the backup',
    })
    await replace.click()
    await expect(page.getByRole('status')).toContainText('restored one trip')
    await expect(dialog).toHaveCount(0)
  } finally {
    sql.close()
  }
})

test('an 80-stop restore keeps the attachment warning and both choices accessible on a phone', async ({
  page,
}) => {
  const { earlier, current } = await backups()
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/settings')
  await restore(page, current)
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
  await restore(page, earlier)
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
  await expect(stops).toContainText(/\) and 53 more/)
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
  await expect(keep).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toContainText('2 of 2')
  await expect(dialog).toContainText('Lisbon by tram')
  await expect(keep).toBeEnabled()
  await page.mouse.click(4, 4)
  await expect(page.getByRole('status')).toContainText('restored no trips')
  await restore(page, current)
  await expect(page.getByRole('status')).toContainText('already match')
  await restore(page, earlier)
  await replace.click()
  await expect(dialog).toContainText('2 of 2')
  await expect(keep).toBeFocused()
  await keep.click()
  await expect(page.getByRole('status')).toContainText('restored one trip')
})

test('a double tap on Replace for trip 2 leaves trip 3 for the planner', async ({
  page,
}) => {
  const { sql, backup } = await sampleDevice()
  sql.exec(`
    UPDATE trips SET name='Lisbon' WHERE id='second';
    INSERT INTO trips SELECT 'third',format_version,'Porto',start_date,end_date,home_currency,status,body,NULL,created_at,updated_at FROM trips WHERE id='second';
  `)
  const earlier = await backup.create()
  sql.exec("UPDATE trips SET name=name || ' by train'")
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/settings')
  await restore(page, await backup.create())
  await expect(page.getByRole('status')).toContainText('restored 3 trips')
  await restore(page, earlier)
  const dialog = page.getByRole('dialog')
  const keep = dialog.getByRole('button', { name: 'Keep my trip' })
  const replace = dialog.getByRole('button', {
    name: 'Replace with the backup',
  })
  await expect(dialog).toContainText('1 of 3')
  await keep.click()
  await expect(dialog).toContainText('2 of 3')
  await expect(dialog).toContainText('Lisbon by train')
  await expect(replace).toBeEnabled()
  // Freeze the third question's clock so even a slow test runner can try every exit.
  await page.clock.install({ time: new Date('2027-05-01T12:00:00Z') })
  await page.clock.pauseAt(new Date('2027-05-01T12:01:00Z'))
  await replace.dblclick({ delay: 50 })
  await expect(dialog).toContainText('3 of 3')
  await expect(dialog).toContainText('Porto by train')
  await page.clock.runFor(699)
  await expect(keep).toBeDisabled()
  await expect(replace).toBeDisabled()
  await keep.click({ force: true })
  await page.keyboard.press('Escape')
  await page.mouse.click(4, 4)
  await expect(dialog).toContainText('3 of 3')
  await expect(keep).toBeFocused()
  await page.clock.resume()
  await keep.click()
  await expect(page.getByRole('status')).toContainText('restored one trip')
  // The local data must match a backup in which only Lisbon reverted.
  sql.exec("UPDATE trips SET name='Lisbon' WHERE id='second'")
  await restore(page, await backup.create())
  await expect(page.getByRole('status')).toContainText('already match')
})

test.describe('with a second window', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true })

  test('a change during the question gets a new question and stays', async ({
    page,
    context,
  }) => {
    test.setTimeout(60_000)
    const { backup, sql } = await sampleDevice()
    const archive = await backup.create()
    sql.close()
    const second = await context.newPage()
    const rename = async (name: string) => {
      await second.goto('/trips/portugal-sample')
      await second.locator('.trip-detail__banner--tappable').tap()
      const form = second.getByRole('dialog', { name: 'Edit trip' })
      const field = form.getByLabel('Name', { exact: true })
      await expect(field).toBeFocused()
      await field.fill(name)
      await form.getByRole('button', { name: 'Save', exact: true }).tap()
      await expect(form).toHaveCount(0, { timeout: 15_000 })
    }
    const heading = second.locator('.trip-detail__banner-title')
    for (const window of [page, second]) await stubNetwork(window)

    await page.goto('/settings')
    await restore(page, archive)
    await expect(page.getByRole('status')).toContainText('restored 2 trips')
    await rename('First name')

    await restore(page, archive)
    const question = page.getByRole('dialog', { name: 'Replace this trip?' })
    const replace = question.getByRole('button', {
      name: 'Replace with the backup',
    })
    const repeated = question.getByText('Another window changed this trip.')
    await expect(question).toContainText('First name')
    await expect(repeated).toHaveCount(0)
    await rename('Second name')

    await expect(replace).toHaveAttribute('aria-disabled', 'false')
    await replace.tap()
    await expect(repeated).toBeVisible()
    await expect(question).toContainText('Second name')
    await second.reload()
    await expect(heading).toHaveText('Second name')

    const keep = question.getByRole('button', { name: 'Keep my trip' })
    await expect(keep).toHaveAttribute('aria-disabled', 'false')
    await keep.tap()
    await expect(page.getByRole('status')).toContainText('restored no trips')
    await second.reload()
    await expect(heading).toHaveText('Second name')
  })
})
