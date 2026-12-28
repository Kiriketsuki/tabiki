import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { sampleDevice } from '@test/helpers/backup-device'

async function attachmentCount(page: Page, seed = false) {
  return page.evaluate(
    (add) =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('tabiki-attachments')
        open.onerror = () =>
          reject(open.error ?? new Error('Cannot open attachments'))
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('files', add ? 'readwrite' : 'readonly')
          const store = tx.objectStore('files')
          if (add)
            store.add(
              { bytes: new ArrayBuffer(1), type: 'application/pdf' },
              'old-booking/loose.pdf',
            )
          const count = store.count()
          tx.oncomplete = () => resolve(count.result)
          tx.onabort = () =>
            reject(tx.error ?? new Error('Cannot count attachments'))
          db.close()
        }
      }),
    seed,
  )
}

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
  browserName,
}) => {
  // Windows WebKit cannot create files in the legacy private folder.
  const legacy = browserName === 'chromium'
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
  const release = await page.evaluateHandle(async (legacy) => {
    const acquired = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    void navigator.locks.request('tabiki-attachments', () => {
      acquired.resolve()
      return resume.promise
    })
    await acquired.promise
    if (!legacy) return resume.resolve
    const root = await navigator.storage.getDirectory()
    const files = await root.getDirectoryHandle('trkip-bookings', {
      create: true,
    })
    const booking = await files.getDirectoryHandle('old-booking', {
      create: true,
    })
    await booking.getFileHandle('old.pdf', { create: true })
    return resume.resolve
  }, legacy)
  const next = await context.newPage()
  try {
    expect(await attachmentCount(page, true)).toBe(3)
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
    expect(await attachmentCount(page)).toBe(3)
    if (legacy) expect(await oldFileExists(page)).toBe(true)
  } finally {
    await release.evaluate((unlock) => unlock())
  }
  await expect.poll(() => attachmentCount(page)).toBe(2)
  if (legacy) await expect.poll(() => oldFileExists(page)).toBe(false)
  await next.reload()
  await next.getByRole('button', { name: 'Open ticket.pdf' }).click()
  await expect(next.getByRole('alert')).toContainText('could not open')
  const download = next.waitForEvent('download')
  await next.getByRole('button', { name: 'Download ticket.pdf' }).click()
  expect(readFileSync(await (await download).path())).toEqual(
    Buffer.from([0, 128, 255]),
  )
  await next.getByRole('button', { name: 'Close' }).click()
  await next.getByRole('button', { name: 'Delete', exact: true }).click()
  await next.getByRole('button', { name: 'Delete file' }).click()
  await expect(next.getByText('No files yet.')).toBeVisible()
  await expect.poll(() => attachmentCount(next)).toBe(0)
})
