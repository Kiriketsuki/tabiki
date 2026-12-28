import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tzOffset } from '@date-fns/tz'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import type { TodayTrip } from '@/domains/today/timeline'
import { sampleTrip } from '@test/helpers/sample-trip'

vi.mock('@date-fns/tz', async (load) => {
  const real = await load<typeof import('@date-fns/tz')>()
  return { ...real, tzOffset: vi.fn(real.tzOffset) }
})

const DAYS = 14
const STOPS = 200
/** Lisbon changes its clock on 28 March 2027, in the middle of this trip. */
const FIRST_DATE = '2027-03-21'

function largeTrip(): TodayTrip {
  const { trip, days, items, destinations, bookings } = sampleTrip()
  const last = addDaysISO(FIRST_DATE, DAYS - 1)
  const manyDays = Array.from({ length: DAYS }, (_, index) => ({
    ...days[0],
    id: `day-${index}`,
    date: addDaysISO(FIRST_DATE, index),
    day_number: index + 1,
  }))
  const located = items.filter((item) => item.location?.lat)
  const manyStops = Array.from({ length: STOPS }, (_, index) => ({
    ...located[0],
    id: `stop-${index}`,
    day_id: `day-${index % DAYS}`,
    category: undefined,
    sort_order: index,
    time_start: `${String(8 + Math.floor(index / DAYS)).padStart(2, '0')}:30`,
    time_end: undefined,
  }))
  return {
    trip: { ...trip, start_date: FIRST_DATE, end_date: last },
    destinations,
    days: manyDays,
    items: manyStops,
    bookings: bookings?.slice(0, 0),
  } as TodayTrip
}

describe('the search for the next stop in a trip with 200 stops', () => {
  let formatters = 0
  const Real = Intl.DateTimeFormat

  beforeEach(() => {
    formatters = 0
    vi.resetModules()
    vi.mocked(tzOffset).mockClear()
    Intl.DateTimeFormat = new Proxy(Real, {
      construct(target, input: ConstructorParameters<typeof Real>) {
        formatters += 1
        return new target(...input)
      },
    })
  })
  afterEach(() => {
    Intl.DateTimeFormat = Real
  })

  it('asks the browser only once for each zone and moment', async () => {
    const { findNextStop } = await import('@/domains/today/next-stop')
    const trip = largeTrip()
    const now = new Date('2027-03-28T10:00:00Z')
    const search = () => findNextStop(trip, now, 'Asia/Singapore')
    const first = search()

    // One formatter tests the zone of the trip. The library keeps its own ones.
    expect(formatters).toBeLessThan(10)
    // Each date and time takes at most four questions, and a midnight counts too.
    const asked = vi.mocked(tzOffset).mock.calls.length
    expect(asked).toBeLessThan(4 * (STOPS + 3 * DAYS))

    expect(search()).toEqual(first)
    expect(formatters).toBeLessThan(10)
    expect(vi.mocked(tzOffset).mock.calls.length).toBe(asked)
  })

  it('finds the right stop on both sides of the clock change', async () => {
    const { findNextStop } = await import('@/domains/today/next-stop')
    const trip = largeTrip()
    const nextAt = (now: string) =>
      findNextStop(
        trip,
        new Date(now),
        'Asia/Singapore',
      ).next?.start?.toISOString()

    // The first stop of each day starts at 08:30 in Lisbon.
    expect(nextAt('2027-03-27T06:00:00Z')).toBe('2027-03-27T08:30:00.000Z')
    expect(nextAt('2027-03-28T06:00:00Z')).toBe('2027-03-28T07:30:00.000Z')
    expect(nextAt('2027-03-29T06:00:00Z')).toBe('2027-03-29T07:30:00.000Z')
  })

  it('forgets old answers, so the memory has an end', async () => {
    const { instantAt } = await import('@/shared/clock')
    const ask = (index: number) =>
      instantAt(addDaysISO('2027-01-01', index), '09:30', 'Europe/Lisbon')
    const first = ask(0)
    for (let index = 1; index <= 5000; index++) ask(index)
    vi.mocked(tzOffset).mockClear()
    expect(ask(0)).toEqual(first)
    expect(tzOffset).toHaveBeenCalled()
  })
})
