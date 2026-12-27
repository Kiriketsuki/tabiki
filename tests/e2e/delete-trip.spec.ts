import { expect, test, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { readFileSync } from 'node:fs'
import { sampleDevice } from '@test/helpers/backup-device'
import {
  openStoredDatabase,
  stubNetwork,
  zipSample,
} from '@test/helpers/real-database'

test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  serviceWorkers: 'block',
})

async function seed(page: Page) {
  await stubNetwork(page)
  await page.clock.setFixedTime(new Date('2027-05-13T12:00:00Z'))
  const source = await sampleDevice()
  source.sql.exec(
    `UPDATE trips SET name='Other sample',start_date='2028-05-13',end_date='2028-05-19' WHERE id='second';
    INSERT INTO bookings (id,trip_id,type,status,name,created_at,updated_at)
    VALUES ('other-flight','second','generic','pending','Other flight','2027-01-01','2027-01-01');
    INSERT INTO booking_attachments VALUES ('other-file','other-flight','document','other.pdf','application/pdf','other-flight/other.pdf',NULL,4,'2027-01-01');`,
  )
  source.files.set('other-flight/other.pdf', new Blob(['keep']))
  await page.goto('/settings')
  await page.getByLabel('Choose a backup').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(await source.backup.create()),
  })
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
  await page.evaluate(async () => {
    const ids = ['portugal-sample', 'second']
    for (const trip of ids) {
      const cache = 'tabiki-map-' + trip + ':' + crypto.randomUUID()
      await (
        await caches.open(cache)
      ).put(
        '/__map/0/0/0',
        new Response(new Uint8Array([1, 2, 3]), {
          headers: { 'Content-Length': '3' },
        }),
      )
      localStorage.setItem(
        'tabiki:saved-map:' + trip,
        JSON.stringify({
          trip,
          cache,
          persistent: true,
          tiles: ['0/0/0'],
          lengths: [3],
          maxZoom: 14,
          overviewZoom: 0,
          stops: [],
          styleVersion: 1,
          version: '20261220_080001_pt',
          storageBytes: 3,
          downloadBytes: 3,
          metadataBytes: null,
          savedAt: '2026-12-27T09:00:00Z',
        }),
      )
      localStorage.setItem(
        'trkip:map:viewport:' + trip,
        JSON.stringify({ center: [-9, 39], zoom: 8, pitch: 0, bearing: 0 }),
      )
    }
    localStorage.setItem(
      'trkip:preferences',
      JSON.stringify({
        sheetDetentByTrip: { 'portugal-sample': 'half', second: 'full' },
        onboardingDismissedTrips: { 'portugal-sample': true, second: true },
      }),
    )
  })
  await page.goto('/trips/portugal-sample')
  await expect(page.getByRole('link', { name: 'Today' })).toBeVisible()
  await page.locator('.trip-detail__banner--tappable').tap()
}

test('backing up or cancelling keeps the trip and the edit', async ({
  page,
}, info) => {
  await seed(page)
  const edit = page.getByRole('dialog', { name: 'Edit trip' })
  await expect(edit.getByLabel('Name')).toBeFocused()
  await expect(edit.locator('.new-trip-modal__panel')).toHaveCSS('opacity', '1')
  await page.screenshot({
    path: info.outputPath('edit.png'),
    animations: 'disabled',
  })
  await edit.getByLabel('Name').fill('Changed name')
  await edit.getByRole('button', { name: 'Delete trip' }).tap()
  const question = page.getByRole('dialog', { name: /Delete.*Portugal Sample/ })
  await expect(question).toContainText(
    '7 days, 40 stops, 3 bookings, 1 file and the saved map',
  )
  await expect(
    question.getByRole('button', { name: 'Keep trip' }),
  ).toBeFocused()
  await page.screenshot({
    path: info.outputPath('question.png'),
    animations: 'disabled',
  })
  const download = page.waitForEvent('download')
  await question.getByRole('button', { name: 'Back up first' }).tap()
  const archive = unzipSync(readFileSync(await (await download).path()))
  const ticket = Object.keys(archive).find(
    (key) =>
      key.startsWith('portugal-sample.trkip/attachments/sample-flight-out/') &&
      key.endsWith('ticket.pdf'),
  )
  expect(ticket).toBeDefined()
  expect(archive[ticket!]).toEqual(new Uint8Array([0, 128, 255]))
  expect(Object.keys(archive).some((key) => key.startsWith('second.'))).toBe(
    false,
  )
  await question.getByRole('button', { name: 'Keep trip' }).tap()
  await expect(edit.getByLabel('Name')).toHaveValue('Changed name')
  await edit.getByRole('button', { name: 'Cancel' }).tap()
  await expect(
    page.getByRole('heading', { name: 'Portugal Sample' }),
  ).toBeVisible()
})

test('deletes one trip, returns to the list and imports it again', async ({
  page,
}, info) => {
  await seed(page)
  await page.getByRole('button', { name: 'Delete trip' }).tap()
  const question = page.getByRole('dialog', { name: /Delete.*Portugal Sample/ })
  await question.getByRole('button', { name: 'Delete trip' }).tap()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('link', { name: 'Today' })).toHaveCount(0)
  await expect(page.locator('[data-trip-id="second"]')).toBeVisible()
  await expect(page.locator('[data-trip-id="portugal-sample"]')).toHaveCount(0)
  const db = await openStoredDatabase(page, info.outputPath('deleted.db'))
  expect(db.prepare('SELECT id FROM trips').all()).toEqual([{ id: 'second' }])
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  db.close()
  const kept = await page.evaluate(async () => {
    const files = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const open = indexedDB.open('tabiki-attachments')
      open.onerror = () => reject(open.error ?? new Error('Cannot open files'))
      open.onsuccess = () => {
        const db = open.result
        const keys = db.transaction('files').objectStore('files').getAllKeys()
        keys.onsuccess = () => resolve(keys.result)
        db.close()
      }
    })
    return {
      files,
      maps: (await caches.keys()).filter((name) =>
        name.startsWith('tabiki-map-'),
      ),
      keys: Object.keys(localStorage)
        .filter(
          (key) =>
            key.startsWith('tabiki:saved-map:') ||
            key.startsWith('trkip:map:viewport:'),
        )
        .sort(),
      preferences: JSON.parse(localStorage.getItem('trkip:preferences')!),
    }
  })
  expect(kept.files).toEqual([
    expect.stringMatching(/^other-flight\/.*other\.pdf$/),
  ])
  expect(kept.maps).toEqual([expect.stringMatching(/^tabiki-map-second:/)])
  expect(kept.keys).toEqual([
    'tabiki:saved-map:second',
    'trkip:map:viewport:second',
  ])
  expect(kept.preferences.sheetDetentByTrip).toEqual({ second: 'full' })
  expect(kept.preferences.onboardingDismissedTrips).toEqual({ second: true })
  await page.goto('/import')
  await page.getByRole('button', { name: /^upload$/i }).tap()
  await page.locator('input[type=file]').setInputFiles({
    name: 'sample.zip',
    mimeType: 'application/zip',
    buffer: zipSample((_name, text) => text),
  })
  for (const name of [/^next/i, /^import/i])
    await page.getByRole('button', { name, disabled: false }).last().tap()
  await expect(page).toHaveURL(/\/trips\/portugal-sample/)
})
