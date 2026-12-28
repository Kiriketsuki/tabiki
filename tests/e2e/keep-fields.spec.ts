import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { checkChange, type Tables } from '@test/helpers/database-changes'
import {
  fillPhone,
  trip,
  booking,
  phone,
  flight,
  tap,
} from '@test/helpers/filled-trip'

test.use(phone)
test.beforeEach(async ({ page }) => fillPhone(page))

async function plan(page: Page) {
  await page.goto(trip)
  await tap(page, 'Open all days')
  // The days open in pairs, and a test can ask for the last one.
  await expect(
    page.getByRole('button', { name: 'Close all days' }),
  ).toBeAttached()
  await expect(
    page.getByText('Lunch at the food market', { exact: true }),
  ).toBeVisible()
}

test('rename a trip', async ({ page }) => {
  await page.goto(trip)
  await page.locator('.trip-detail__banner--tappable').tap()
  await page.getByLabel('Name', { exact: true }).fill('Portugal by train')
  await checkChange(
    page,
    async () => {
      await tap(page, 'Save')
      await expect(
        page.getByRole('heading', { name: 'Portugal by train' }),
      ).toBeVisible()
    },
    (db) => {
      db.trips['portugal-sample'].name = 'Portugal by train'
    },
  )
})

test('extend the trip by two empty days and keep the original plan', async ({
  page,
}) => {
  await page.goto(trip)
  await page.locator('.trip-detail__banner--tappable').tap()
  const end = page.getByRole('textbox', { name: 'End', exact: true })
  await end.fill('2027-05-18')
  await checkChange(
    page,
    async () => {
      await tap(page, 'Save')
      await expect(page.locator('.trip-detail__banner-range')).toHaveText(
        '10 to 18 May 2027 · 9 days',
      )
    },
    (db, after) => {
      db.trips['portugal-sample'].end_date = '2027-05-18'
      for (const [day, date] of [
        [8, '2027-05-17'],
        [9, '2027-05-18'],
      ] as const) {
        const id = Object.keys(after.days).find(
          (key) => !db.days[key] && after.days[key].date === date,
        )
        if (!id) throw new Error('Missing day for ' + date)
        db.days[id] = {
          id,
          trip_id: 'portugal-sample',
          format_version: '1.0',
          date,
          day_number: day,
          title: null,
          cities: null,
          body: '',
          extra_fields: null,
        }
      }
    },
  )
})

test('edit only the price of a stop with a linked booking', async ({
  page,
}) => {
  await plan(page)
  await page.getByText('Lunch at the food market', { exact: true }).tap()
  await tap(page, 'Edit')
  const amount = page.locator('input[inputmode="decimal"]')
  await expect(amount).toHaveValue('18.00')
  await amount.fill('20.5')
  await checkChange(
    page,
    async () => {
      await tap(page, 'Save')
      await expect(amount).toBeHidden()
    },
    (db) => {
      db.items['lunch-market'].cost_amount = 2050
    },
  )
})

test('rename one stop with a saved address and extra fields', async ({
  page,
}) => {
  await plan(page)
  await page.getByText('Arrive in Lisbon on EX101', { exact: true }).tap()
  await tap(page, 'Edit')
  await page.getByPlaceholder('Name of the stop').fill('Landing')
  await checkChange(
    page,
    async () => {
      await tap(page, 'Save')
      await expect(
        page.getByText('Landing', { exact: true }).first(),
      ).toBeVisible()
    },
    (db) => {
      db.items['arrive-lisbon'].name = 'Landing'
    },
  )
})

test('rename a booking of each kind', async ({ page }) => {
  test.setTimeout(90000)
  for (const id of [
    flight,
    'sample-hotel-lisbon',
    'generic',
    'restaurant',
    'activity',
  ]) {
    await test.step(id, async () => {
      await page.goto(booking(id))
      await tap(page, 'Edit')
      const name = 'Changed ' + id
      await page.getByLabel('Name', { exact: true }).fill(name)
      await checkChange(
        page,
        async () => {
          await tap(page, 'Save booking')
          await expect(
            page.getByRole('button', { name: 'Edit', exact: true }),
          ).toBeVisible()
        },
        (db) => {
          db.bookings[id].name = name
        },
      )
    })
  }
})

test('link and unlink one stop', async ({ page }) => {
  await page.goto(booking(flight))
  const links = page.getByRole('button', { name: 'Remove', exact: true })
  await expect(links).toHaveCount(1)
  const link = { booking_id: flight, item_id: 'metro-to-hotel' }
  const key = flight + '/metro-to-hotel'
  await checkChange(
    page,
    async () => {
      await page.getByText('Other stops').tap()
      await page
        .locator('.booking-stops')
        .getByRole('button', { name: 'Add', exact: true })
        .first()
        .tap()
      await expect(links).toHaveCount(2)
    },
    (db) => {
      db.booking_item_links[key] = link
    },
  )
  await checkChange(
    page,
    async () => {
      await links.last().tap()
      await expect(links).toHaveCount(1)
    },
    (db) => {
      delete db.booking_item_links[key]
    },
  )
})

function added(db: Tables, after: Tables, table: string) {
  const ids = Object.keys(after[table]).filter((key) => !db[table][key])
  expect(ids).toHaveLength(1)
  const id = ids[0]
  db[table][id] = after[table][id]
  return id
}

test('add and remove a photo beside the ticket and its thumbnail', async ({
  page,
}) => {
  await page.goto(booking(flight))
  await expect(page.getByText('ticket.pdf')).toBeVisible()
  const photo = readFileSync('public/icons/icon-192x192.png')
  let id = ''
  await checkChange(
    page,
    async () => {
      await page.locator('input[capture]').setInputFiles({
        name: 'lisbon.png',
        mimeType: 'image/png',
        buffer: photo,
      })
      await expect(page.getByText('lisbon.png')).toBeVisible()
    },
    (db, after) => {
      id = added(db, after, 'booking_attachments')
      expect(db.booking_attachments[id]).toMatchObject({
        booking_id: flight,
        kind: 'photo',
        filename: 'lisbon.png',
        size_bytes: photo.length,
      })
    },
  )
  await checkChange(
    page,
    async () => {
      await page
        .getByText('lisbon.png')
        .locator('../..')
        .getByRole('button', { name: 'Delete' })
        .tap()
      await tap(page, 'Delete file')
      await expect(page.getByText('lisbon.png')).toHaveCount(0)
    },
    (db) => {
      delete db.booking_attachments[id]
    },
  )
})

test('add and delete one booking', async ({ page }) => {
  await page.goto(booking('new'))
  await page.getByLabel('Name', { exact: true }).fill('New ticket')
  let id = ''
  await checkChange(
    page,
    async () => {
      await tap(page, 'Save booking')
      await expect(
        page.getByRole('button', { name: 'Delete booking' }),
      ).toBeVisible()
    },
    (db, after) => {
      id = added(db, after, 'bookings')
      expect(db.bookings[id]).toMatchObject({
        name: 'New ticket',
        trip_id: 'portugal-sample',
      })
    },
  )
  await checkChange(
    page,
    async () => {
      await tap(page, 'Delete booking')
      await page
        .getByRole('group', { name: 'Delete this booking?' })
        .getByRole('button', { name: 'Delete booking' })
        .tap()
      await page.waitForURL(/sheet=bookings/)
    },
    (db) => {
      delete db.bookings[id]
    },
  )
})

test('add and delete a stop', async ({ page }) => {
  await plan(page)
  await page.getByRole('button', { name: 'Add stop' }).last().tap()
  await page.getByPlaceholder('Name of the stop').fill('New stop for lunch')
  await tap(page, 'meal')
  // The line about stops that are not on the map names it, too.
  const stop = page.locator('[data-item-id]', {
    hasText: 'New stop for lunch',
  })
  let id = ''
  await checkChange(
    page,
    async () => {
      await tap(page, 'Save')
      await expect(stop).toBeVisible()
    },
    (db, after) => {
      id = added(db, after, 'items')
      expect(db.items[id].name).toBe('New stop for lunch')
    },
  )
  await stop.tap()
  await tap(page, 'Delete')
  await checkChange(
    page,
    async () => {
      await tap(page, 'Delete stop')
      await expect(stop).toHaveCount(0)
    },
    (db) => {
      delete db.items[id]
    },
  )
})

test('assign a pin to the last day', async ({ page }) => {
  await plan(page)
  const lane = page.locator('[data-unscheduled-swimlane]')
  await expect(lane).toBeVisible()
  await checkChange(
    page,
    async () => {
      await lane.getByRole('button', { name: 'Day 7' }).tap()
      await expect(lane).toHaveCount(0)
    },
    (db, after) => {
      const stop = db.items[added(db, after, 'items')]
      expect(stop).toMatchObject({
        name: 'Extra place',
        location_address: 'Other address',
        location_place_id: 'other-id',
      })
      Object.assign(db.pins.loose, {
        source: 'itinerary',
        day_id: stop.day_id,
        sort_order: stop.sort_order,
      })
    },
  )
})

test('set up a budget on the other trip', async ({ page }) => {
  await page.goto('/trips/second?sheet=budget')
  await tap(page, 'Set up budget')
  await page.locator('#budget-total').fill('900')
  await page
    .getByText('Food', { exact: true })
    .locator('..')
    .locator('input[type=number]')
    .fill('200')
  await checkChange(
    page,
    async () => {
      await tap(page, 'Save budget')
      await expect(
        page.getByText('Left', { exact: true }).first(),
      ).toBeVisible()
    },
    (db, after) => {
      const id = added(db, after, 'budget_plans')
      expect(db.budget_plans[id]).toMatchObject({
        trip_id: 'second',
        total_amount: 900,
      })
      for (const key of ['food', 'hotels', 'flights', 'activities', 'misc']) {
        const row = after.budget_categories[id + '-' + key]
        expect(row).toMatchObject({
          plan_id: id,
          category: key,
          allocated_amount: key === 'food' ? 200 : 0,
        })
        db.budget_categories[id + '-' + key] = row
      }
    },
  )
})

// The dashboard currently has no edit controls. Use the store it loaded on this phone.
test('edit an allocation and change how a booking counts', async ({ page }) => {
  await page.goto(trip + '?sheet=budget')
  await expect(page.getByText('Left', { exact: true }).first()).toBeVisible()
  const change = (allocation: boolean) =>
    page.evaluate(async (allocation) => {
      const root = document.querySelector('#app') as HTMLElement & {
        __vue_app__: {
          config: {
            globalProperties: {
              $pinia: {
                _s: Map<
                  string,
                  import('@/domains/budget/stores/budget-store').BudgetStoreApi
                >
              }
            }
          }
        }
      }
      const store =
        root.__vue_app__.config.globalProperties.$pinia._s.get('budget')
      if (!store) throw new Error('Budget is not open')
      if (allocation) await store.updateAllocation('plan', 'food', 225, 'SGD')
      else
        await store.setBookingOverride({
          bookingId: 'sample-flight-out',
          excluded: false,
        })
    }, allocation)
  await checkChange(
    page,
    () => change(true),
    (db) => {
      db.budget_categories['plan-food'].allocated_amount = 225
    },
  )
  await checkChange(
    page,
    () => change(false),
    (db) => {
      db.booking_budget_overrides[flight].excluded = 0
    },
  )
})
