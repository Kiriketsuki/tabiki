import { describe, expect, it } from 'vitest'
import { leaveTime } from '@/domains/today/leave-time'
import { findNextStop } from '@/domains/today/next-stop'
import type { TodayTrip } from '@/domains/today/timeline'
import type { Walk } from '@/domains/route/services/saved-walks'
import { instantAt } from '@/shared/clock'
import { changeItem, sampleTrip } from '@test/helpers/sample-trip'

const ZONE = 'Europe/Lisbon'
const trip = sampleTrip()
const idOf = (name: string): string => {
  const item = trip.items.find((candidate) => candidate.name === name)
  if (!item) throw new Error(`No stop ${name}`)
  return item.id
}
const LUNCH = idOf('Lunch near the gardens')
const MUSEUM = idOf('MAAT museum')
const TOWER = idOf('Belém Tower')
const PASTRY = { lat: 38.6975, lng: -9.2033 }
const MAAT = { lat: 38.6959, lng: -9.1948 }

/** A made-up answer of the route service: 14 minutes from the lunch to MAAT. */
const walk: Walk = { from: PASTRY, to: MAAT, seconds: 840, meters: 1050 }

/** The lunch ends at 14:20, and the museum starts at 14:45. */
function lineAt(
  time: string,
  changed: TodayTrip = withoutBooking,
  walks: readonly Walk[] = [walk],
) {
  const now = instantAt('2027-05-11', time, ZONE)
  const { next } = findNextStop(changed, now, ZONE)
  return leaveTime(changed, next, walks, now, ZONE)
}
const withoutBooking = changeItem(trip, MUSEUM, { booked: false, fixed: false })

describe('leaveTime', () => {
  it('rounds the way up and the moment down, with a reserve', () => {
    expect(lineAt('14:00')).toEqual({
      minutes: 15,
      from: 'Pastéis de Belém',
      leaveBy: '14:25',
    })
  })

  it('gives a stop with a booking five more minutes', () => {
    const booked = changeItem(trip, MUSEUM, { booked: true, fixed: undefined })
    expect(lineAt('14:00', booked)?.leaveBy).toBe('14:20')
  })

  it('counts from the moved time', () => {
    const later = changeItem(withoutBooking, MUSEUM, { time_start: '15:15' })
    expect(lineAt('14:00', later)?.leaveBy).toBe('14:55')
  })

  it('keeps the way when the moment to leave is over', () => {
    expect(lineAt('14:30')).toEqual({ minutes: 15, from: 'Pastéis de Belém' })
  })

  it('starts at the last stop that nobody skipped', () => {
    const skipped = changeItem(withoutBooking, LUNCH, { skipped: true })
    expect(lineAt('14:00', skipped)).toBeUndefined()
    const fromTower = { ...walk, from: { lat: 38.6916, lng: -9.216 } }
    expect(lineAt('14:00', skipped, [fromTower])?.from).toBe('Belém Tower')
  })

  it.each<[string, TodayTrip, readonly Walk[]]>([
    ['no saved way', withoutBooking, []],
    [
      'a place that moved',
      changeItem(withoutBooking, MUSEUM, {
        location: { name: 'MAAT', lat: 38.7, lng: -9.1 },
      }),
      [walk],
    ],
    [
      'a stop without a place',
      changeItem(withoutBooking, LUNCH, { location: { name: 'Lunch' } }),
      [walk],
    ],
    [
      'only the way back',
      withoutBooking,
      [{ ...walk, from: MAAT, to: PASTRY }],
    ],
    [
      'a transport before',
      changeItem(withoutBooking, LUNCH, { type: 'transport' }),
      [walk],
    ],
    [
      'a transport next',
      changeItem(withoutBooking, MUSEUM, { type: 'transport' }),
      [walk],
    ],
    [
      'a plan without room for the way',
      changeItem(withoutBooking, LUNCH, { time_end: '14:40', duration: 80 }),
      [walk],
    ],
    [
      'two stops that overlap',
      changeItem(withoutBooking, LUNCH, { time_end: '15:00', duration: 100 }),
      [walk],
    ],
    [
      'a long stop earlier in the day that is not over',
      changeItem(withoutBooking, TOWER, { time_end: '16:00', duration: 230 }),
      [walk],
    ],
  ])('says nothing for %s', (_, changed, walks) => {
    expect(lineAt('14:00', changed, walks)).toBeUndefined()
  })

  it('says nothing for the first stop of a day, also when a way fits', () => {
    const now = instantAt('2027-05-11', '08:00', ZONE)
    const { next } = findNextStop(withoutBooking, now, ZONE)
    expect(next?.name).toBe('Jerónimos Monastery')
    expect(leaveTime(withoutBooking, next, [walk], now, ZONE)).toBeUndefined()
  })

  it('says nothing for a stop that runs now', () => {
    expect(lineAt('14:46')).toBeUndefined()
  })
})
