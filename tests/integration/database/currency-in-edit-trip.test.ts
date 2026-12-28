// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBudgetStore } from '@/domains/budget/stores/budget-store'
import { changeTrip } from '@/domains/itinerary/services/change-trip'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { openAppDatabase, type AppDatabase } from '@test/helpers/app-database'
import { stubLocalStorage } from '@test/helpers/fake-local-storage'
import {
  OTHER_TRIP,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

let app: AppDatabase
beforeEach(async () => {
  app = await openAppDatabase()
  stubLocalStorage()
  vi.stubGlobal('fetch', () => Promise.reject(new Error('no signal')))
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

describe('a booking that has no currency', () => {
  const loseCurrency = async () => {
    // The budget of the sample leaves out the flight.
    const id = 'sample-hotel-lisbon'
    await app.db.execute(
      `UPDATE bookings SET cost_currency = NULL WHERE id = ?`,
      [id],
    )
    return async () => (await prices()).find((row) => row['id'] === id)
  }
  const spent = async () => {
    const store = createBudgetStore({ db: app.db })
    await store.loadForTrip(TRIP)
    const { actual, skippedBookings } = store.summary.value!
    return { actual, skippedBookings }
  }

  it('keeps its currency when the currency of the trip stays', async () => {
    const priceOf = await loseCurrency()
    await save()
    expect(await priceOf()).toMatchObject({ cost_currency: null })
  })

  it('counts the same in a budget that has another currency than the trip', async () => {
    const priceOf = await loseCurrency()
    await app.db.executeBatch([
      { sql: `UPDATE budget_plans SET home_currency = 'EUR'` },
      ...['SGD', 'JPY'].map((base) => ({
        sql: `INSERT OR REPLACE INTO exchange_rate_cache
                (base_currency, target_currency, rate, fetched_at)
              VALUES (?, 'EUR', 0.5, ?)`,
        params: [base, new Date().toISOString()],
      })),
    ])
    expect((await load()).home_currency).toBe('SGD')
    const before = await spent()
    expect(before.actual.hotels).toBeGreaterThan(0)

    await save('JPY')
    expect(await spent()).toEqual(before)
    expect(await priceOf()).toMatchObject({ cost_currency: 'EUR' })
  })

  it('gets the old currency of the trip when there is no budget', async () => {
    const priceOf = await loseCurrency()
    await app.db.execute(`DELETE FROM budget_plans WHERE trip_id = ?`, [TRIP])
    await save('JPY')
    expect(await priceOf()).toMatchObject({ cost_currency: 'SGD' })
  })
})
