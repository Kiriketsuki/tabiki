import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useActiveTripStore } from '@/domains/today/stores/active-trip-store'
import {
  TEST_DAY_KEY,
  useTestDayStore,
} from '@/domains/today/stores/test-day-store'
import { clock, setClockOffset } from '@/shared/clock'
import { sampleDevice } from '@test/helpers/backup-device'
import { stubLocalStorage } from '@test/helpers/fake-local-storage'

const TRIP = 'portugal-sample'
const REAL = Date.parse('2027-12-01T10:00:00Z')
const HOUR = 3_600_000
const noon = {
  moment: new Date('2027-05-13T11:00:00Z'),
  zone: 'Europe/Lisbon',
}

let phone: Awaited<ReturnType<typeof sampleDevice>>

/** A new store, as after a restart of the app. The storage stays. */
function restart(): void {
  setActivePinia(createPinia())
  setClockOffset(0)
  useTestDayStore()
}
async function activeTrip(): Promise<string | undefined> {
  const store = useActiveTripStore()
  await store.refresh(phone.db)
  return store.slug
}

beforeEach(async () => {
  phone = await sampleDevice()
  phone.sql.exec("DELETE FROM trips WHERE id = 'second'")
  vi.useFakeTimers({ toFake: ['Date'], now: REAL })
  stubLocalStorage()
  restart()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  setClockOffset(0)
  phone.sql.close()
})

describe('the clock during a test', () => {
  it('shows the chosen moment, and the time runs on from there', () => {
    useTestDayStore().show(TRIP, noon)
    expect(clock.now()).toEqual(noon.moment)
    vi.setSystemTime(REAL + HOUR)
    expect(clock.now()).toEqual(new Date(noon.moment.getTime() + HOUR))
  })

  it('leaves the real time alone, which saved records use', () => {
    useTestDayStore().show(TRIP, noon)
    expect(new Date()).toEqual(new Date(REAL))
  })

  it('is the real clock at once after the end, also after a restart', () => {
    useTestDayStore().show(TRIP, noon)
    useTestDayStore().end()
    expect(clock.now()).toEqual(new Date(REAL))
    restart()
    expect(clock.now()).toEqual(new Date(REAL))
    expect(useTestDayStore().test).toBeUndefined()
  })

  it('stays after a restart, and the store knows about the test', () => {
    useTestDayStore().show(TRIP, noon)
    vi.setSystemTime(REAL + HOUR)
    restart()
    expect(useTestDayStore().test?.tripId).toBe(TRIP)
    expect(clock.now()).toEqual(new Date(noon.moment.getTime() + HOUR))
  })

  it('works without storage until the restart', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError')
    })
    useTestDayStore().show(TRIP, noon)
    expect(clock.now()).toEqual(noon.moment)
    vi.restoreAllMocks()
    vi.useFakeTimers({ toFake: ['Date'], now: REAL })
    restart()
    expect(clock.now()).toEqual(new Date(REAL))
  })
})

describe('a test ends by itself', () => {
  it('after 24 hours, and a jump does not make it longer', () => {
    useTestDayStore().show(TRIP, noon)
    vi.setSystemTime(REAL + 23 * HOUR)
    useTestDayStore().show(TRIP, noon)
    useTestDayStore().endWhenOver()
    expect(useTestDayStore().test).toBeDefined()
    vi.setSystemTime(REAL + 24 * HOUR)
    useTestDayStore().endWhenOver()
    expect(useTestDayStore().test).toBeUndefined()
    expect(clock.now()).toEqual(new Date(REAL + 24 * HOUR))
  })

  it('before the first page, when the app was closed for a day', () => {
    useTestDayStore().show(TRIP, noon)
    vi.setSystemTime(REAL + 25 * HOUR)
    restart()
    expect(clock.now()).toEqual(new Date(REAL + 25 * HOUR))
    expect(localStorage.getItem(TEST_DAY_KEY)).toBeNull()
  })

  it('when another window ends it', () => {
    useTestDayStore().show(TRIP, noon)
    localStorage.removeItem(TEST_DAY_KEY)
    useTestDayStore().load()
    expect(clock.now()).toEqual(new Date(REAL))
  })
})

describe('the active trip during a test', () => {
  it('is the tested trip, and nothing after the end', async () => {
    expect(await activeTrip()).toBeUndefined()
    useTestDayStore().show(TRIP, noon)
    expect(await activeTrip()).toBe(TRIP)
    useTestDayStore().end()
    expect(await activeTrip()).toBeUndefined()
  })

  it('is never another trip on the same dates', async () => {
    const columns = phone.sql
      .prepare("SELECT name FROM pragma_table_info('trips')")
      .all()
      .map(({ name }) => String(name))
    const values = columns.map((name) => {
      if (name === 'id') return "'later'"
      return name === 'start_date' ? "'2027-05-12'" : name
    })
    phone.sql.exec(
      `INSERT INTO trips (${columns.join()}) SELECT ${values.join()} FROM trips`,
    )
    useTestDayStore().show('later', noon)
    expect(await activeTrip()).toBe('later')
    useTestDayStore().show(TRIP, noon)
    expect(await activeTrip()).toBe(TRIP)
  })

  it.each([
    ['the day before the trip', '2027-05-09T10:00:00Z'],
    ['a day of the trip', '2027-05-12T10:00:00Z'],
  ])('is the real one on %s, and the test ends', async (_name, day) => {
    vi.setSystemTime(new Date(day))
    restart()
    useTestDayStore().show(TRIP, {
      ...noon,
      moment: new Date('2027-05-16T09:00:00Z'),
    })
    expect(await activeTrip()).toBe(TRIP)
    expect(useTestDayStore().test).toBeUndefined()
    expect(clock.now()).toEqual(new Date(day))
  })

  it('ends with the trip, when someone deletes it', async () => {
    useTestDayStore().show(TRIP, noon)
    phone.sql.exec(`DELETE FROM trips WHERE id = '${TRIP}'`)
    expect(await activeTrip()).toBeUndefined()
    expect(useTestDayStore().test).toBeUndefined()
  })
})
