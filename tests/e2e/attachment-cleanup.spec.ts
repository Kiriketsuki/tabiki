import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'

async function oldFileExists(page: Page) {
  return page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    try {
      const files = await root.getDirectoryHandle('trkip-bookings')
      const booking = await files.getDirectoryHandle('old-booking')
      await booking.getFileHandle('old.pdf')
      return true
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError')
        return false
      throw error
    }
  })
}

test('startup waits for another tab and only removes files with no row', async ({
  page,
  context,
}) => {
  const { backup } = await sampleDevice()
  await page.goto('/settings')
  await expect(page.getByRole('button', { name: 'Restore' })).toBeEnabled()
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await backup.create()),
  })
  await expect(page.getByRole('status')).toContainText('restored 2 trips')

  // Hold the same Web Lock that a backup takes in another tab.
  const release = await page.evaluateHandle(async () => {
    const acquired = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    void navigator.locks.request('tabiki-attachments', () => {
      acquired.resolve()
      return resume.promise
    })
    await acquired.promise
    const root = await navigator.storage.getDirectory()
    const files = await root.getDirectoryHandle('trkip-bookings', {
      create: true,
    })
    const booking = await files.getDirectoryHandle('old-booking', {
      create: true,
    })
    await booking.getFileHandle('old.pdf', { create: true })
    return resume.resolve
  })
  const next = await context.newPage()
  try {
    await next.goto('/trips/portugal-sample/bookings/sample-flight-out')
    await expect(next.getByText('ticket.pdf')).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(async () =>
          (await navigator.locks.query()).pending?.some(
            (lock) => lock.name === 'tabiki-attachments',
          ),
        ),
      )
      .toBe(true)
    expect(await oldFileExists(page)).toBe(true)
  } finally {
    await release.evaluate((unlock) => unlock())
  }
  await expect.poll(() => oldFileExists(page)).toBe(false)
  await next.reload()
  const download = next.waitForEvent('download')
  await next.getByRole('button', { name: 'Download ticket.pdf' }).click()
  expect(readFileSync(await (await download).path())).toEqual(
    Buffer.from([0, 128, 255]),
  )
  await next.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(next.getByText('No attachments yet.')).toBeVisible()
  const remaining = await next.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('tabiki-attachments')
        open.onerror = () =>
          reject(open.error ?? new Error('Cannot open attachments'))
        open.onsuccess = () => {
          const db = open.result
          const count = db.transaction('files').objectStore('files').count()
          count.onsuccess = () => resolve(count.result)
          count.onerror = () =>
            reject(count.error ?? new Error('Cannot count attachments'))
          db.close()
        }
      }),
  )
  expect(remaining).toBe(0)
})
