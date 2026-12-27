// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { SqliteAdapter } from '@/shared/db/SqliteAdapter'
import { openAppDatabase } from '@test/helpers/app-database'
import { saveFullSampleTrip, TRIP } from '@test/helpers/full-sample-trip'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('reads a whole trip under one lock and sees the next save from another window', async () => {
  const { db, storage } = await openAppDatabase()
  await saveFullSampleTrip(db)
  const trips = new TripRepository(db)
  const other = new SqliteAdapter()
  await other.init()
  const locks = vi.spyOn(navigator.locks, 'request')
  const commits = storage.commits.length
  const trip = await trips.findWithEverything(TRIP)
  expect(trip?.items).toHaveLength(40)
  expect(trip?.booking_budget_overrides).toHaveLength(1)
  expect(locks).toHaveBeenCalledTimes(1)
  expect(storage.commits).toHaveLength(commits)

  await other.executeBatch([
    {
      sql: 'UPDATE bookings SET name = ? WHERE id = ?',
      params: ['Evening flight', 'sample-flight-out'],
    },
    {
      sql: 'UPDATE items SET name = ? WHERE id = ?',
      params: ['New arrival', 'arrive-lisbon'],
    },
  ])
  locks.mockClear()
  const updated = await trips.findWithEverything(TRIP)
  expect(updated?.bookings).toContainEqual(
    expect.objectContaining({ name: 'Evening flight' }),
  )
  expect(updated?.items).toContainEqual(
    expect.objectContaining({ name: 'New arrival' }),
  )
  expect(locks).toHaveBeenCalledTimes(1)
})
