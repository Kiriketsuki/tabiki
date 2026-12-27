import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'
import { unpackBackup } from '@/domains/trip-data/adapters/backup-archive'

const booking = '/trips/portugal-sample/bookings/sample-flight-out'
const photo = Buffer.alloc(5 * 1024 * 1024)
readFileSync('public/icons/icon-192x192.png').copy(photo)
photo[photo.length - 1] = 73

async function restore(page: Page, archive: Uint8Array) {
  await page.goto('/settings')
  await expect(page.getByRole('button', { name: 'Restore' })).toBeEnabled()
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(archive),
  })
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
  await page.goto(booking)
}

test('save and open a 5 MB photo without createWritable and back up every file', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    Reflect.deleteProperty(FileSystemFileHandle.prototype, 'createWritable')
    Object.defineProperty(navigator, 'canShare', { value: () => false })
  })
  const { backup, files } = await sampleDevice()
  await restore(page, await backup.create())
  expect(
    await page.evaluate(
      () => 'createWritable' in FileSystemFileHandle.prototype,
    ),
  ).toBe(false)
  await page.locator('input[capture]').setInputFiles({
    name: 'lisbon.png',
    mimeType: 'image/png',
    buffer: photo,
  })
  await expect(page.getByText('lisbon.png')).toBeVisible()
  await page.reload()
  await expect(page.getByText('ticket.pdf')).toBeVisible()
  await page.getByRole('button', { name: 'Open lisbon.png' }).click()
  const image = page.getByRole('dialog').getByRole('img')
  await expect(image).toHaveJSProperty('naturalWidth', 192)
  await page.getByRole('button', { name: 'Close' }).click()

  await page.goto('/settings')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Back up everything' }).click()
  const { attachments } = await unpackBackup(
    readFileSync(await (await download).path()),
  )
  for (const [name, file] of files) {
    expect(attachments.get(name)).toEqual(
      new Uint8Array(await file.arrayBuffer()),
    )
  }
  const saved = [...attachments.values()].find(
    (bytes) => bytes.length === photo.length,
  )
  expect(saved && photo.equals(saved)).toBe(true)
})

test('a failed attachment write leaves the booking and its other files available', async ({
  page,
}) => {
  const { backup } = await sampleDevice()
  await restore(page, await backup.create())
  await expect(page.getByText('ticket.pdf')).toBeVisible()
  await page.evaluate(() => {
    Object.defineProperty(navigator.storage, 'getDirectory', {
      value: () =>
        Promise.reject(new DOMException('Storage full', 'QuotaExceededError')),
    })
  })
  await page.locator('input[capture]').setInputFiles({
    name: 'failed.png',
    mimeType: 'image/png',
    buffer: Buffer.from('test'),
  })
  await expect(page.getByRole('alert')).toContainText('could not save')
  await expect(page.getByRole('button', { name: 'Take photo' })).toBeEnabled()
  await page.reload()
  await expect(page.getByText('ticket.pdf')).toBeVisible()
  await expect(page.getByText('failed.png')).toHaveCount(0)
})

test('a browser without workers warns before the file picker and keeps old documents', async ({
  page,
}) => {
  const { backup } = await sampleDevice()
  await restore(page, await backup.create())
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'Worker')
  })
  await page.reload()
  await expect(
    page.getByText('This browser cannot save attachments.', { exact: false }),
  ).toBeVisible()
  await expect(page.locator('input[capture]')).toHaveCount(0)
  await expect(
    page.getByRole('link', { name: 'Download ticket.pdf' }),
  ).toBeVisible()
})
