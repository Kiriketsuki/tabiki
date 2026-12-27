import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'

const booking = '/trips/portugal-sample/bookings/sample-flight-out'

// Both synthetic PDFs have a red rectangle on page one and a blue one on page two.
// The locked copy has the password "sample".
async function restoreTicket(page: Page, name: string) {
  const { backup, files, sql } = await sampleDevice()
  const bytes = readFileSync('tests/fixtures/' + name)
  files.set(
    'sample-flight-out/ticket.pdf',
    new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
  )
  sql
    .prepare('UPDATE booking_attachments SET size_bytes = ? WHERE id = ?')
    .run(bytes.length, 'file')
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

test('open the first ticket offline, zoom, turn the page and return to the booking', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await restoreTicket(page, 'ticket.pdf')
  const viewer = /\/(?:PdfTicket|pdf\.worker\.min|pdf)-[^/]+\.(?:m?js)/
  const resources = () =>
    page.evaluate(() =>
      performance.getEntriesByType('resource').map((entry) => entry.name),
    )
  expect((await resources()).some((url) => viewer.test(url))).toBe(false)
  await context.setOffline(true)
  await page.goto(booking)
  const open = page.getByRole('button', { name: 'Open ticket.pdf' })
  await expect(open).toBeVisible()
  expect((await resources()).some((url) => viewer.test(url))).toBe(false)
  await open.click()
  const dialog = page.getByRole('dialog')
  const canvas = dialog.locator('canvas')
  const pixel = () =>
    canvas.evaluate((el: HTMLCanvasElement) =>
      Array.from(
        el.getContext('2d')!.getImageData(el.width / 2, el.height / 2, 1, 1)
          .data,
      ),
    )
  await expect.poll(pixel).toEqual([255, 0, 0, 255])
  expect((await resources()).some((url) => viewer.test(url))).toBe(true)
  const width = await canvas.evaluate((el) => el.clientWidth)
  expect(width).toBe(
    await canvas.evaluate((el) => el.parentElement!.clientWidth),
  )
  await canvas.evaluate((el) => {
    function pinch(type: string, distance: number) {
      const event = new Event(type, { bubbles: true, cancelable: true })
      const touches = distance
        ? [
            { clientX: 180 - distance, clientY: 220 },
            { clientX: 180 + distance, clientY: 220 },
          ]
        : []
      Object.defineProperty(event, 'touches', { value: touches })
      el.dispatchEvent(event)
    }
    pinch('touchstart', 30)
    pinch('touchmove', 60)
    pinch('touchend', 0)
  })
  await expect
    .poll(() => canvas.evaluate((el) => el.clientWidth))
    .toBe(width * 2)
  await dialog.getByRole('button', { name: 'Next page' }).click()
  await expect.poll(pixel).toEqual([0, 0, 255, 255])
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(open).toBeVisible()
  await expect(page).toHaveURL(new RegExp(booking + '$'))
})

test('a locked ticket explains the problem and keeps the original download', async ({
  page,
}) => {
  await restoreTicket(page, 'locked-ticket.pdf')
  await page.goto(booking)
  await page.getByRole('button', { name: 'Open ticket.pdf' }).click()
  await expect(page.getByRole('alert')).toContainText('password')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download ticket.pdf' }).click()
  expect(readFileSync(await (await download).path())).toEqual(
    readFileSync('tests/fixtures/locked-ticket.pdf'),
  )
})
