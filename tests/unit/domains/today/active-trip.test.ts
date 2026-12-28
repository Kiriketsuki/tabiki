import { describe, expect, it } from 'vitest'
import { pickActiveTrip } from '@/domains/today/active-trip'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import { instantAt } from '@/shared/clock'
import { sampleTrip } from '@test/helpers/sample-trip'

const LISBON = 'Europe/Lisbon'
const HOME = 'Asia/Singapore'
const sample = sampleTrip()

function active(moment: Date, trips = [sample], phone = HOME) {
  return pickActiveTrip(trips, moment, phone)?.trip.slug
}

function tripOf(slug: string, start: string, end: string): MappedEntities {
  return {
    ...sample,
    trip: { ...sample.trip, id: slug, slug, start_date: start, end_date: end },
    days: [],
    items: [],
    bookings: [],
  }
}

describe('when the app opens on Today', () => {
  it.each(['', 'soon', '2027-02-29'])(
    'keeps the other trip when one day has the date "%s"',
    (date) => {
      const trip = { ...sample, days: [{ ...sample.days[0], date }] }
      const other = tripOf('other', '2027-05-01', '2027-05-30')
      const noon = instantAt('2027-05-12', '12:00', LISBON)
      expect(active(noon, [trip, other])).toBe('other')
      expect(active(noon, [trip])).toBeUndefined()
    },
  )

  it('also leaves out a trip whose own dates do not fit the calendar', () => {
    const bad = tripOf('bad', '2027-05-11', 'soon')
    const noon = instantAt('2027-05-12', '12:00', LISBON)
    expect(active(noon, [bad, sample])).toBe('portugal-sample')
  })

  it.each([
    ['two days before', '2027-05-08', '23:59', HOME, undefined],
    ['the start of the day before', '2027-05-09', '00:00', HOME, sample],
    ['the day before, in the evening', '2027-05-09', '18:00', HOME, sample],
    ['the first day', '2027-05-10', '12:00', LISBON, sample],
    ['the last minute of the last day', '2027-05-16', '23:59', LISBON, sample],
    ['the day after', '2027-05-17', '00:00', LISBON, undefined],
  ])('%s', (_name, date, time, zone, expected) => {
    expect(active(instantAt(date, time, zone))).toBe(expected?.trip.slug)
  })

  it('uses the dates and not the status of the trip', () => {
    const done = {
      ...sample,
      trip: { ...sample.trip, status: 'completed' as const },
    }
    const noon = instantAt('2027-05-12', '12:00', LISBON)
    expect(active(noon, [done])).toBe('portugal-sample')
  })

  it('takes the trip that started last when two trips cover today', () => {
    const long = tripOf('long', '2027-05-01', '2027-05-30')
    const noon = instantAt('2027-05-12', '12:00', LISBON)
    expect(active(noon, [sample, long])).toBe('portugal-sample')
    expect(active(noon, [long, sample])).toBe('portugal-sample')
  })

  it('stays on the trip that runs when another one starts tomorrow', () => {
    const next = tripOf('next', '2027-05-13', '2027-05-20')
    const noon = instantAt('2027-05-12', '12:00', LISBON)
    expect(active(noon, [sample, next])).toBe('portugal-sample')
  })

  it('has no trip on an empty phone', () => {
    expect(active(new Date('2027-05-12T12:00:00Z'), [])).toBeUndefined()
  })
})
