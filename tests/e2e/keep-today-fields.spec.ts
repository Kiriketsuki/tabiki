import { test, expect, type Page } from '@playwright/test'
import {
  checkChange,
  snapshot,
  differences,
  type Tables,
} from '@test/helpers/database-changes'
import { fillPhone, trip, phone, tap } from '@test/helpers/filled-trip'

test.use(phone)
test.beforeEach(async ({ page }) => {
  await fillPhone(page, { missingTime: true })
  await page.goto(trip + '/today')
  await expect(page.locator('.today__day')).toBeVisible()
})

async function changeAndUndo(
  page: Page,
  act: () => Promise<unknown>,
  edit: (tables: Tables, after: Tables) => void,
) {
  const before = await snapshot(page)
  const undo = page.getByRole('button', { name: 'Undo', exact: true })
  await checkChange(
    page,
    async () => {
      await act()
      await expect(undo).toBeVisible()
    },
    (expected, after) => {
      edit(expected, after)
      const key = 'portugal-sample/undo'
      const saved = after.plan_snapshots[key]
      expect(saved).toMatchObject({ kind: 'undo', trip_date: '2027-05-10' })
      expected.plan_snapshots[key] = saved
    },
  )
  await undo.tap()
  await expect(undo).toHaveCount(0)
  expect(differences(before, await snapshot(page))).toEqual([])
}

test('add a stop for any time on Today, then undo', async ({ page }) => {
  await tap(page, 'Add a stop')
  await page.getByLabel('Name', { exact: true }).fill('Buy stamps')
  await tap(page, 'Any time')
  await changeAndUndo(
    page,
    () => tap(page, 'Add'),
    (db, after) => {
      const ids = Object.keys(after.items).filter((id) => !db.items[id])
      expect(ids).toHaveLength(1)
      const [id] = ids
      const stop = after.items[id]
      expect(stop).toMatchObject({
        day_id: db.items['lunch-market'].day_id,
        name: 'Buy stamps',
        type: 'activity',
        duration: 15,
        time_start: null,
        time_end: null,
      })
      db.items[id] = stop
    },
  )
})

test('skip, move, fix and put back a stop on Today', async ({ page }) => {
  test.setTimeout(120_000)
  await changeAndUndo(
    page,
    () =>
      page.locator('.today-next').getByRole('button', { name: 'Skip' }).tap(),
    (db) => {
      Object.assign(db.items['river-square'].extra_fields as object, {
        skipped: true,
      })
    },
  )
  await tap(page, /Sunset from the viewpoint/)
  await changeAndUndo(
    page,
    () => page.getByRole('switch').tap(),
    (db) => {
      Object.assign(db.items['sunset-view'].extra_fields as object, {
        fixed: false,
      })
    },
  )
  await page.locator('.today-next').getByRole('button', { name: 'Later' }).tap()
  await tap(page, '15 min')
  await changeAndUndo(
    page,
    () => tap(page, 'Save new times'),
    (db) => {
      Object.assign(db.items['river-square'], {
        time_start: '14:15',
        time_end: '15:45',
      })
    },
  )
  await page.locator('.today-next').getByRole('button', { name: 'Later' }).tap()
  await tap(page, 'After another stop')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Sunset from the viewpoint/ })
    .tap()
  await changeAndUndo(
    page,
    () => tap(page, 'Save new times'),
    (db) => {
      Object.assign(db.items['river-square'], {
        time_start: '21:15',
        time_end: '22:45',
      })
    },
  )
  await page
    .locator('.today-current')
    .filter({ hasText: 'Lunch at the food market' })
    .tap()
  await tap(page, 'Stay longer')
  await tap(page, '15 min')
  // The preview keeps a half hour for the walk after lunch.
  await expect(page.getByRole('dialog')).toContainText('14:15')
  await changeAndUndo(
    page,
    () => tap(page, 'Save new times'),
    (db) => {
      Object.assign(db.items['lunch-market'], {
        time_end: '13:45',
        duration: 90,
      })
      Object.assign(db.items['river-square'], {
        time_start: '14:15',
        time_end: '15:45',
      })
    },
  )
  await page.clock.setFixedTime(new Date('2027-05-10T07:00:00Z'))
  await page.reload()
  await tap(page, /Arrive in Lisbon on EX101/)
  await changeAndUndo(
    page,
    () => tap(page, 'Put back'),
    (db) => {
      delete (db.items['arrive-lisbon'].extra_fields as Record<string, unknown>)
        .skipped
    },
  )
})

test('add a missing time without changing the place, then undo', async ({
  page,
}) => {
  await tap(page, /Metro to the hotel/)
  await tap(page, 'Add time or place')
  await page.locator('#today-time').fill('10:20')
  await changeAndUndo(
    page,
    () => tap(page, 'Save'),
    (db) => {
      db.items['metro-to-hotel'].time_start = '10:20'
    },
  )
})
