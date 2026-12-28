import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useActiveTripStore } from '@/domains/today/stores/active-trip-store'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import { clock } from '@/shared/clock'
import { sampleDevice } from '@test/helpers/backup-device'

const NOON = Date.parse('2027-05-13T11:00:00Z')
const MINUTE = 60_000

let phone: Awaited<ReturnType<typeof sampleDevice>>
let queries: number

/** Refreshes the store and counts the reads of the database. */
async function refresh(): Promise<number> {
  queries = 0
  await useActiveTripStore().refresh(phone.db)
  return queries
}

beforeEach(async () => {
  setActivePinia(createPinia())
  vi.spyOn(clock, 'now').mockReturnValue(new Date(NOON))
  phone = await sampleDevice()
  phone.sql.exec("DELETE FROM trips WHERE id = 'second'")
  const execute = phone.db.execute.bind(phone.db)
  vi.spyOn(phone.db, 'execute').mockImplementation((sql, params) => {
    queries += 1
    return execute(sql, params)
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  phone.sql.close()
})

describe('the active trip at each page change', () => {
  // A test day also asks for the trip of the real date. In 2099 no trip runs.
  it('keeps the list of the first paint when it asks for the real date', async () => {
    await refresh()
    const list = localStorage.getItem('tabiki:coming-trips')
    expect(list).toContain('portugal-sample')
    vi.useFakeTimers({
      now: new Date('2099-01-01T12:00:00Z'),
      toFake: ['Date'],
    })
    await useActiveTripStore().findRealTrip(phone.db)
    vi.useRealTimers()
    expect(localStorage.getItem('tabiki:coming-trips')).toBe(list)
  })

  it('reads the whole trip once, and then only the list of trips', async () => {
    expect(await refresh()).toBeGreaterThan(1)
    expect(useActiveTripStore().slug).toBe('portugal-sample')
    expect(await refresh()).toBe(1)
    expect(useActiveTripStore().slug).toBe('portugal-sample')
  })

  it.each([
    [
      'new dates',
      "UPDATE trips SET start_date='2027-05-20', end_date='2027-05-22'",
    ],
    ['a deleted trip', 'DELETE FROM trips'],
  ])('notices %s at once', async (_name, sql) => {
    await refresh()
    phone.sql.exec('DELETE FROM days')
    phone.sql.exec(sql)
    await refresh()
    expect(useActiveTripStore().slug).toBeUndefined()
  })

  it('notices the end of the trip without any change of the trip', async () => {
    await refresh()
    vi.mocked(clock.now).mockReturnValue(new Date('2027-05-17T00:30:00Z'))
    await refresh()
    expect(useActiveTripStore().slug).toBeUndefined()
  })

  it('shows the made-up trip only during its own test day', async () => {
    phone.sql.exec('PRAGMA foreign_keys = OFF')
    phone.sql.exec("UPDATE trips SET id = 'example-portugal'")
    for (const table of ['days', 'destinations', 'bookings'])
      phone.sql.exec(`UPDATE ${table} SET trip_id = 'example-portugal'`)
    await refresh()
    expect(useActiveTripStore().slug).toBeUndefined()

    vi.spyOn(useTestDayStore(), 'test', 'get').mockReturnValue({
      tripId: 'example-portugal',
      zone: 'Europe/Lisbon',
      offset: 0,
      startedAt: Date.now(),
    })
    await refresh()
    expect(useActiveTripStore().slug).toBe('example-portugal')
  })

  it('looks again after a quarter of an hour', async () => {
    await refresh()
    vi.mocked(clock.now).mockReturnValue(new Date(NOON + 14 * MINUTE))
    expect(await refresh()).toBe(1)
    vi.mocked(clock.now).mockReturnValue(new Date(NOON + 15 * MINUTE))
    expect(await refresh()).toBeGreaterThan(1)
  })

  it('tries again after a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.mocked(phone.db.execute).mockRejectedValueOnce(new Error('busy'))
    await refresh()
    expect(useActiveTripStore().slug).toBeUndefined()
    await refresh()
    expect(useActiveTripStore().slug).toBe('portugal-sample')
  })
})
