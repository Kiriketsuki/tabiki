// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { changeTrip } from '@/domains/itinerary/services/change-trip'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import {
  OTHER_TRIP,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

let app: AppDatabase
beforeEach(async () => {
  app = await openAppDatabase()
  await saveFullSampleTrip(app.db)
})
afterEach(() => vi.unstubAllGlobals())

const load = async () => (await new TripRepository(app.db).findById(TRIP))!
const save = async (currency?: string) => {
  const trip = await load()
  return changeTrip(app.db, trip, trip, 0, { currency })
}
const prices = () =>
  app.db.execute(
    `SELECT id, trip_id, cost_amount, cost_currency FROM bookings ORDER BY id`,
  )

it('changes the currency of this trip only', async () => {
  const other = await new TripRepository(app.db).findById(OTHER_TRIP)
  expect((await save('JPY')).trip.home_currency).toBe('JPY')
  expect(await new TripRepository(app.db).findById(OTHER_TRIP)).toEqual(other)
})

it('leaves each saved price and the budget as they are', async () => {
  const read = async () => {
    const { items, budgets, plans } = {
      items: await app.db.execute('SELECT * FROM items ORDER BY id'),
      budgets: await app.db.execute('SELECT * FROM budget_categories'),
      plans: await app.db.execute('SELECT * FROM budget_plans'),
    }
    return { items, budgets, plans, prices: await prices() }
  }
  const before = await read()
  expect(before.plans.length).toBeGreaterThan(0)
  await save('JPY')
  expect(await read()).toEqual(before)
})

it('writes the old currency to a booking that has none', async () => {
  const { home_currency: old } = await load()
  const [{ id }] = await app.db.execute(
    `SELECT id FROM bookings WHERE trip_id = ? AND cost_amount IS NOT NULL`,
    [TRIP],
  )
  await app.db.execute(
    `UPDATE bookings SET cost_currency = NULL WHERE id = ?`,
    [id],
  )
  await save()
  const priceOf = async () => (await prices()).find((row) => row['id'] === id)
  expect(await priceOf()).toMatchObject({ cost_currency: null })
  await save('JPY')
  expect(await priceOf()).toMatchObject({ cost_currency: old })
})
