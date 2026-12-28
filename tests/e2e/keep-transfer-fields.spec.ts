import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { strFromU8, strToU8, zipSync, unzipSync } from 'fflate'
import {
  checkChange,
  differences,
  snapshot,
  type Tables,
} from '@test/helpers/database-changes'
import { fillPhone, phone, tap, trip, restore } from '@test/helpers/filled-trip'

test.use(phone)
test.beforeEach(async ({ page }) => fillPhone(page))

async function backup(page: Page) {
  await page.goto('/settings')
  await expect(
    page.getByRole('button', { name: 'Back up everything' }),
  ).toBeVisible()
  const download = page.waitForEvent('download')
  await checkChange(page, () => tap(page, 'Back up everything'))
  return readFileSync(await (await download).path())
}

// Use the readable export from the ZIP that a person actually downloaded.
function readable(data: Buffer, rename = false) {
  const files: Record<string, Uint8Array> = {}
  for (const [path, bytes] of Object.entries(unzipSync(data))) {
    const prefix = 'portugal-sample.trkip/'
    if (path.startsWith(prefix) && path.endsWith('.trkip')) {
      files[path.slice(prefix.length)] = rename
        ? strToU8(
            strFromU8(bytes).replace(
              'Arrive in Lisbon on EX101',
              'Land in Lisbon',
            ),
          )
        : bytes
    }
  }
  expect(Object.keys(files)).toHaveLength(8)
  return Buffer.from(zipSync(files))
}

async function upload(page: Page, buffer: Buffer) {
  await page.goto('/import')
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer,
  })
  await page.getByRole('button', { name: 'Import', exact: true }).tap()
}

async function remove(page: Page) {
  await page.goto(trip)
  await page.locator('.trip-detail__banner--tappable').tap()
  await tap(page, 'Delete trip')
  await page
    .getByRole('dialog', { name: /Delete.*Portugal Sample/ })
    .getByRole('button', { name: 'Delete trip' })
    .tap()
  await expect(page.locator('[data-trip-id="second"]')).toBeVisible()
}

function onlyOther(db: Tables) {
  delete db.trips['portugal-sample']
  db.days = { 'second-day': db.days['second-day'] }
  for (const table of [
    'items',
    'bookings',
    'booking_item_links',
    'booking_attachments',
    'destinations',
    'trip_tags',
    'routes',
    'pins',
    'budget_plans',
    'budget_categories',
    'booking_budget_overrides',
    'plan_snapshots',
  ]) {
    db[table] = {}
  }
}

// A restore must use another key if the browser cannot rule out a file
// at the old path. Check both byte sequences at the keys that SQLite saved.
async function checkRestored(page: Page, saved: Tables) {
  const expected = structuredClone(saved)
  const actual = await snapshot(page)
  const original = expected.booking_attachments.file
  const restored = actual.booking_attachments.file
  const keys = ['file_path', 'thumbnail_path'].map((field) => {
    const path = String(restored[field])
    if (path !== original[field]) {
      expect(path.replace(/^([^/]+\/)[\da-f-]{36}-/i, '$1')).toBe(
        original[field],
      )
    }
    original[field] = path
    return path
  })
  expect.soft(differences(expected, actual)).toEqual([])
  const files = await page.evaluate(
    (paths) =>
      new Promise<number[][]>((resolve, reject) => {
        const request = indexedDB.open('tabiki-attachments')
        request.onerror = () =>
          reject(request.error ?? new Error('Cannot open files'))
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('files')
          const reads = paths.map((key) => tx.objectStore('files').get(key))
          tx.onabort = () => reject(tx.error ?? new Error('Cannot read files'))
          tx.oncomplete = () =>
            resolve(
              reads.map((read) => [...new Uint8Array(read.result?.bytes)]),
            )
          db.close()
        }
      }),
    keys,
  )
  expect(files).toEqual([[0, 128, 255], [...strToU8('thumbnail')]])
}

test('delete a trip, restore the backup and replace an edit', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const bytes = await backup(page)
  const original = await snapshot(page)
  await checkChange(page, () => remove(page), onlyOther)
  await restore(page, bytes)
  await expect(page.getByRole('status')).toContainText(/restored (one|1) trip/)
  await checkRestored(page, original)
  await page.goto(trip)
  await page.locator('.trip-detail__banner--tappable').tap()
  await page.getByLabel('Name', { exact: true }).fill('New name')
  await tap(page, 'Save')
  await expect(page.getByRole('heading', { name: 'New name' })).toBeVisible()
  await restore(page, bytes)
  const replace = page.getByRole('button', {
    name: 'Replace with the backup',
  })
  await expect(replace).toHaveAttribute('aria-disabled', 'false')
  await replace.tap()
  await expect(page.getByRole('status')).toContainText(/restored (one|1) trip/)
  await checkRestored(page, original)
})

// A fresh import generates local keys. Match the records by their stable
// fields, then check every reference against the new keys.
function freshImport(db: Tables, after: Tables) {
  for (const [table, field] of [
    ['days', 'day_number'],
    ['destinations', 'sort_order'],
    ['budget_plans', 'trip_id'],
    ['budget_categories', 'category'],
  ]) {
    for (const [id, row] of Object.entries(db[table])) {
      if (row.trip_id === 'second') continue
      const entry = Object.entries(after[table]).find(
        ([, other]) =>
          other.trip_id === row.trip_id && other[field] === row[field],
      )
      if (!entry) continue
      const [key, copy] = entry
      const children =
        table === 'days'
          ? [...Object.values(db.items), ...Object.values(db.pins)]
          : table === 'budget_plans'
            ? Object.values(db.budget_categories)
            : []
      const ref = table === 'days' ? 'day_id' : 'plan_id'
      for (const child of children)
        if (child[ref] === row.id) child[ref] = copy.id
      delete db[table][id]
      db[table][key] = { ...row, id: copy.id }
      if (table === 'budget_plans') db[table][key].created_at = copy.created_at
    }
  }
  db.trips['portugal-sample'].created_at =
    after.trips['portugal-sample'].created_at
  // Only the full backup holds the cached directions. The offline map computes new legs.
  db.routes = {}
  newRoutes(db, after, 31)
}

function newRoutes(db: Tables, after: Tables, count: number) {
  const added = Object.entries(after.routes).filter(([id]) => !db.routes[id])
  expect(added).toHaveLength(count)
  for (const [id, leg] of added) {
    expect(leg).toMatchObject({
      trip_id: 'portugal-sample',
      source: 'haversine',
      stale: 0,
      mode_override: 0,
      from_day_id: db.items[String(leg.from_item_id)].day_id,
      to_day_id: db.items[String(leg.to_item_id)].day_id,
    })
    db.routes[id] = leg
  }
}

async function waitForRoutes(page: Page, count: number) {
  await expect
    .poll(async () => Object.keys((await snapshot(page)).routes).length, {
      timeout: 45_000,
    })
    .toBe(count)
}

const NIGHT_WAY = encodeURIComponent('portugal-sample:sunset-view:monastery')

function keepBoth(db: Tables, after: Tables) {
  const old = db.items['arrive-lisbon']
  const stops = Object.values(db.items).filter(
    (row) => row.day_id === old.day_id,
  )
  // The other five stops are equal, so the day does not get them again.
  const copies = Object.keys(after.items).filter((id) => !db.items[id])
  expect(copies).toHaveLength(1)
  db.items[copies[0]] = {
    ...old,
    id: copies[0],
    sort_order: stops.length,
    name: 'Land in Lisbon',
  }
  // The new stop is a transport, so it stands inside the way over the night. The
  // page works out this way again, and the kind that the person chose stays.
  const { source, distance_m, duration_s, geometry, stale } =
    after.routes[NIGHT_WAY]
  expect({ source, stale }).toEqual({ source: 'haversine', stale: 0 })
  Object.assign(db.routes[NIGHT_WAY], {
    source,
    distance_m,
    duration_s,
    geometry,
  })
}

for (const choice of [
  'Keep yours',
  'Take from the file',
  'Keep both',
  'Start again',
  'Pick one',
]) {
  test('merge one renamed stop with ' + choice, async ({ page }) => {
    test.setTimeout(75_000)
    const file = readable(await backup(page), true)
    await checkChange(
      page,
      async () => {
        await upload(page, file)
        await expect(page.getByText(/Day 1 of \d+ to compare/)).toBeVisible()
        if (choice === 'Pick one') {
          await page
            .getByRole('checkbox', { name: /Arrive in Lisbon on EX101/ })
            .tap()
          await page.getByRole('checkbox', { name: /Land in Lisbon/ }).tap()
        } else {
          if (choice === 'Start again') await tap(page, 'Take from the file')
          await tap(page, choice)
        }
        await tap(page, 'Save this trip')
        await page.waitForURL('**/trips/portugal-sample**')
        await expect(page.locator('.trip-detail__banner')).toBeVisible()
        if (choice === 'Keep both')
          await expect
            .poll(async () => (await snapshot(page)).routes[NIGHT_WAY]?.stale, {
              timeout: 45_000,
            })
            .toBe(0)
      },
      (db, after) => {
        if (choice === 'Take from the file' || choice === 'Pick one')
          db.items['arrive-lisbon'].name = 'Land in Lisbon'
        if (choice === 'Keep both') keepBoth(db, after)
      },
    )
  })
}

test('import the readable export into an empty trip slot', async ({ page }) => {
  test.setTimeout(90_000)
  const file = readable(await backup(page))
  const original = await snapshot(page)
  await remove(page)
  await upload(page, file)
  // The export holds only the name of the ticket, so the import says so first.
  await tap(page, 'Open the trip')
  await expect(page.locator('.trip-detail__banner')).toBeVisible()
  await waitForRoutes(page, 31)
  const actual = await snapshot(page)
  freshImport(original, actual)
  expect(differences(original, actual)).toEqual([])
})
