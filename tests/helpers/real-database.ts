import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, type Locator, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'

// Helpers for browser tests that use the real database of the app.

const SAMPLE_DIR = 'tests/fixtures/portugal-sample'
const STORE_NAME = 'tabiki-vfs'
const DATABASE_PATH = '/trkip.db'

interface StoredBlock {
  readonly position: number
  readonly bytes: number[]
}

export type ChangeFile = (name: string, text: string) => string

export function zipSample(change: ChangeFile): Buffer {
  const files = readdirSync(SAMPLE_DIR).map((name) => [
    name,
    strToU8(change(name, readFileSync(join(SAMPLE_DIR, name), 'utf8'))),
  ])
  return Buffer.from(
    zipSync(Object.fromEntries(files) as Record<string, Uint8Array>),
  )
}

export async function stubNetwork(page: Page): Promise<void> {
  await page.route(/^https:\/\//, (route) => route.abort())
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  )
}

/** Firefox and WebKit refuse a load that starts while the page still reloads. */
export async function openWhenFree(page: Page, path: string): Promise<void> {
  await expect(async () => {
    await page.goto(path)
  }).toPass({ timeout: 20_000 })
}

/** Uploads the sample trip and stops on the preview. */
export async function previewSample(
  page: Page,
  change: ChangeFile = (_name, text) => text,
): Promise<void> {
  await openWhenFree(page, '/import')
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample(change),
  })
}

/** Uploads the sample trip and stops after the click on "Import". */
export async function uploadSample(
  page: Page,
  change?: ChangeFile,
): Promise<void> {
  await previewSample(page, change)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

export async function importSample(
  page: Page,
  change?: ChangeFile,
): Promise<void> {
  await uploadSample(page, change)
  await page.waitForURL(/\/trips\/portugal/)
}

/**
 * Copies the database that the page keeps in IndexedDB into a file and opens it.
 * Each save of the app is one IndexedDB transaction, so the copy is complete.
 */
export async function openStoredDatabase(
  page: Page,
  file: string,
): Promise<DatabaseSync> {
  const blocks = await page.evaluate(
    ({ name, path }) =>
      new Promise<StoredBlock[]>((resolve, reject) => {
        const opening = indexedDB.open(name)
        opening.onerror = () => reject(new Error('The store does not open.'))
        opening.onsuccess = () => {
          const connection = opening.result
          const reading = connection
            .transaction('blocks')
            .objectStore('blocks')
            .getAll(IDBKeyRange.bound([path, -Infinity], [path, Infinity]))
          reading.onsuccess = () => {
            connection.close()
            const rows = reading.result as Array<{
              offset: number
              data: Uint8Array
            }>
            resolve(
              rows.map((row) => ({
                position: Math.abs(row.offset),
                bytes: [...row.data],
              })),
            )
          }
        }
      }),
    { name: STORE_NAME, path: DATABASE_PATH },
  )

  const size = Math.max(...blocks.map((b) => b.position + b.bytes.length))
  const bytes = Buffer.alloc(size)
  for (const block of blocks) bytes.set(block.bytes, block.position)
  writeFileSync(file, bytes)
  return new DatabaseSync(file, { readOnly: true })
}

/**
 * Opens the form of the trip and waits until it is ready. The form gives the name
 * field the focus at most 33 ms after the tap. A person cannot type that fast, but a
 * test can, and its text would land in the name.
 */
export async function openTripForm(page: Page): Promise<Locator> {
  await page.locator('.trip-detail__banner--tappable').tap()
  const dialog = page.getByRole('dialog', { name: 'Edit trip' })
  await expect(dialog.getByLabel('Name', { exact: true })).toBeFocused()
  await dialog.evaluate(
    () => new Promise((resolve) => setTimeout(resolve, 200)),
  )
  return dialog
}
