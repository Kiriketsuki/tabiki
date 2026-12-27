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
  await tap(page, /^upload$/i)
  await page
    .locator('input[type=file]')
    .setInputFiles({
      name: 'portugal-sample.zip',
      mimeType: 'application/zip',
      buffer,
    })
  for (const name of [/^next/i, /^import/i])
    await page.getByRole('button', { name, disabled: false }).last().tap()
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
  for (const table of [
    'items',
    'days',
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

test('delete a trip, restore the backup and replace an edit', async ({
  page,
}) => {
  const bytes = await backup(page)
  const original = await snapshot(page)
  await checkChange(page, () => remove(page), onlyOther)
  await restore(page, bytes)
  await expect(page.getByRole('status')).toContainText(/restored (one|1) trip/)
  expect.soft(differences(original, await snapshot(page))).toEqual([])
  await page.goto(trip)
  await page.locator('.trip-detail__banner--tappable').tap()
  await page.getByLabel('Name', { exact: true }).fill('New name')
  await tap(page, 'Save')
  await expect(page.getByRole('heading', { name: 'New name' })).toBeVisible()
  await checkChange(
    page,
    async () => {
      await restore(page, bytes)
      const replace = page.getByRole('button', {
        name: 'Replace with the backup',
      })
      await expect(replace).toHaveAttribute('aria-disabled', 'false')
      await replace.tap()
      await expect(page.getByRole('status')).toContainText(
        /restored (one|1) trip/,
      )
    },
    (db) => {
      db.trips['portugal-sample'].name = 'Portugal Sample'
    },
  )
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
      const entry = Object.entries(after[table]).find(
        ([, other]) => other[field] === row[field],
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
    .poll(async () => Object.keys((await snapshot(page)).routes).length)
    .toBe(count)
}

function keepBoth(db: Tables, after: Tables) {
  const firstDay = db.items['arrive-lisbon'].day_id
  const originals = Object.values(db.items).filter(
    (row) => row.day_id === firstDay,
  )
  const copies = Object.entries(after.items).filter(([id]) => !db.items[id])
  expect(copies).toHaveLength(originals.length)
  for (const [id, row] of copies) {
    const order = Number(row.sort_order) - originals.length
    const old = originals.find((original) => original.sort_order === order)!
    db.items[id] = {
      ...old,
      id: row.id,
      sort_order: row.sort_order,
      name: order === 0 ? 'Land in Lisbon' : old.name,
    }
  }
  // The four new stops with a place split one overnight leg into five.
  delete db.routes[encodeURIComponent('portugal-sample:sunset-view:monastery')]
  newRoutes(db, after, 5)
}

for (const choice of [
  'Keep yours',
  'Take incoming',
  'Keep both',
  'Reset',
  'Pick one',
]) {
  test('merge one renamed stop with ' + choice, async ({ page }) => {
    const file = readable(await backup(page), true)
    await checkChange(
      page,
      async () => {
        await upload(page, file)
        await expect(page.getByText(/Conflict 1 of/)).toBeVisible()
        if (choice === 'Pick one') {
          await page
            .getByRole('checkbox', { name: /Arrive in Lisbon on EX101/ })
            .tap()
          await page.getByRole('checkbox', { name: /Land in Lisbon/ }).tap()
        } else {
          if (choice === 'Reset') await tap(page, 'Take incoming')
          await tap(page, choice)
        }
        await tap(page, 'Apply Merge')
        await page.waitForURL('**/trips/portugal-sample**')
        await expect(page.locator('.trip-detail__banner')).toBeVisible()
        if (choice === 'Keep both') await waitForRoutes(page, 35)
      },
      (db, after) => {
        if (choice === 'Take incoming' || choice === 'Pick one')
          db.items['arrive-lisbon'].name = 'Land in Lisbon'
        if (choice === 'Keep both') keepBoth(db, after)
      },
    )
  })
}

test('import the readable export into an empty trip slot', async ({ page }) => {
  const file = readable(await backup(page))
  const original = await snapshot(page)
  await remove(page)
  await upload(page, file)
  await expect(page.locator('.trip-detail__banner')).toBeVisible()
  await waitForRoutes(page, 31)
  const actual = await snapshot(page)
  freshImport(original, actual)
  expect(differences(original, actual)).toEqual([])
})
