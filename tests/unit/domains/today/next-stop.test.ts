import { describe, expect, it } from 'vitest'
import { findNextStop, markStops } from '@/domains/today/next-stop'
import type { TodayTrip } from '@/domains/today/timeline'
import { instantAt, localTime } from '@/shared/clock'
import {
  changeItem,
  itemsOfDay,
  removeItems,
  sampleTrip,
} from '@test/helpers/sample-trip'

const LISBON = 'Europe/Lisbon'
const PHONE = 'Asia/Singapore'
const sample = sampleTrip()

/** What the screen shows when a clock in Portugal has this date and time. */
function show(date: string, time: string, trip: TodayTrip = sample) {
  return showAt(instantAt(date, time, LISBON), trip)
}

function showAt(moment: Date, trip: TodayTrip = sample, phone = PHONE) {
  const view = findNextStop(trip, moment, phone)
  const { next } = view
  return {
    date: view.date,
    phase: view.phase,
    next: next?.id,
    nextDate: next?.date,
    nextTime: next?.start && localTime(next.start, next.zone),
    nextIsNow: view.nextIsNow,
    code: next?.bookings.at(0)?.confirmation_code,
    current: view.current.map((stop) => stop.id),
    later: view.later.map((stop) => stop.id),
    anyTime: view.anyTime.map((stop) => stop.id),
  }
}

it('marks the dated stops when an older day has no date', () => {
  const days = sample.days.map((day, index) =>
    index === 0 ? { ...day, date: '' } : day,
  )
  const trip = { ...sample, days }
  expect(show('2027-05-11', '07:00', trip).next).toBe('monastery')
  expect(show('2027-05-08', '07:00', trip).phase).toBe('before')
  expect(trip.days[0].date).toBe('')
})

describe('the states in section 1 of the design', () => {
  it('07:00: first timed stop, with the time until then', () => {
    expect(show('2027-05-11', '07:00')).toMatchObject({
      date: '2027-05-11',
      phase: 'running',
      next: 'monastery',
      nextTime: '09:30',
      nextIsNow: false,
      current: [],
      later: [
        'custard-tarts',
        'belem-tower',
        'lunch-belem',
        'maat-visit',
        'dinner-rossio',
      ],
    })
  })

  it('Between two stops: next timed stop', () => {
    expect(show('2027-05-14', '13:05')).toMatchObject({
      phase: 'running',
      next: 'checkin-porto',
      nextTime: '13:30',
      code: 'EXAMPLE3',
      current: [],
      later: ['station-tiles', 'tower-climb', 'dinner-ribeira'],
    })
  })

  it('During a stop: next timed stop, and the current stop with its code', () => {
    const now = instantAt('2027-05-10', '11:25', LISBON)
    expect(showAt(now)).toMatchObject({
      phase: 'running',
      next: 'lunch-market',
      nextTime: '12:15',
      nextIsNow: false,
      current: ['drop-bags'],
    })
    const [current] = findNextStop(sample, now, PHONE).current
    expect(current.bookings.at(0)?.confirmation_code).toBe('EXAMPLE2')
  })

  it('Late at night: today is done, then the first stop of tomorrow', () => {
    expect(show('2027-05-11', '22:40')).toMatchObject({
      date: '2027-05-11',
      phase: 'done',
      next: 'train-sintra',
      nextDate: '2027-05-12',
      nextTime: '08:41',
      later: expect.arrayContaining(['pena-palace', 'lunch-sintra']) as unknown,
    })
  })

  it('Day with no plan: then the next planned stop', () => {
    const trip = removeItems(sample, itemsOfDay(sample, '2027-05-13'))
    expect(show('2027-05-13', '10:00', trip)).toMatchObject({
      date: '2027-05-13',
      phase: 'empty',
      next: 'checkout-lisbon',
      nextDate: '2027-05-14',
      nextTime: '08:30',
      code: 'EXAMPLE2',
    })
  })

  it('Day before the trip: a flight of tonight', () => {
    const now = instantAt('2027-05-09', '18:00', PHONE)
    expect(showAt(now)).toMatchObject({
      date: '2027-05-09',
      phase: 'before',
      next: 'sample-flight-out',
      nextDate: '2027-05-09',
      nextTime: '23:50',
      code: 'EXAMPLE1',
    })
  })

  it('Day before the trip: the first stop when no flight leaves', () => {
    const now = instantAt('2027-05-09', '18:00', PHONE)
    expect(showAt(now, { ...sample, bookings: [] })).toMatchObject({
      phase: 'before',
      next: 'arrive-lisbon',
      nextDate: '2027-05-10',
    })
  })

  it('Last stop of the trip over: no stop, after the last flight stayed until midnight', () => {
    expect(show('2027-05-16', '23:59')).toMatchObject({
      phase: 'running',
      next: 'fly-home',
      nextIsNow: true,
      current: [],
    })
    expect(show('2027-05-17', '00:00')).toMatchObject({
      phase: 'over',
      next: undefined,
      current: [],
    })
  })
})

describe('which stop is next', () => {
  it.each([
    ['09:29', 'monastery', false, []],
    ['09:30', 'monastery', true, []],
    ['09:44', 'monastery', true, []],
    ['09:45', 'custard-tarts', false, ['monastery']],
    ['10:59', 'custard-tarts', false, ['monastery']],
    ['11:00', 'custard-tarts', false, []],
  ])(
    'keeps a long stop large for 15 minutes: %s',
    (time, next, nextIsNow, current) => {
      expect(show('2027-05-11', time)).toMatchObject({
        next,
        nextIsNow,
        current,
      })
    },
  )

  it('keeps a stop of 20 minutes large for half its length', () => {
    expect(show('2027-05-10', '11:19').next).toBe('drop-bags')
    expect(show('2027-05-10', '11:20')).toMatchObject({
      next: 'lunch-market',
      current: ['drop-bags'],
    })
  })

  it('ignores a skipped stop', () => {
    const trip = changeItem(sample, 'monastery', { skipped: true })
    expect(show('2027-05-11', '07:00', trip).next).toBe('custard-tarts')
    expect(show('2027-05-11', '10:00', trip).current).toEqual([])
  })

  it('counts a day with only skipped stops as a day with no plan', () => {
    const trip = itemsOfDay(sample, '2027-05-13').reduce(
      (changed, id) => changeItem(changed, id, { skipped: true }),
      sample,
    )
    expect(show('2027-05-13', '10:00', trip).phase).toBe('empty')
  })

  it('shows an any time stop only after the last timed stop', () => {
    const trip = changeItem(
      removeItems(sample, ['last-dinner-lisbon']),
      'tile-shop',
      { time_start: undefined, time_end: undefined },
    )
    expect(show('2027-05-13', '13:30', trip)).toMatchObject({
      next: 'aquarium',
      anyTime: ['tile-shop'],
    })
    expect(show('2027-05-13', '18:10', trip)).toMatchObject({
      phase: 'running',
      next: 'tile-shop',
      nextTime: undefined,
      anyTime: [],
    })
  })

  it('does not say that today is done during the last stop', () => {
    expect(show('2027-05-11', '20:00')).toMatchObject({
      phase: 'running',
      next: 'train-sintra',
      current: ['dinner-rossio'],
    })
  })

  it('keeps both stops when two overlap', () => {
    const trip = changeItem(sample, 'custard-tarts', {
      time_start: '10:00',
      time_end: '10:50',
    })
    expect(show('2027-05-11', '10:05', trip)).toMatchObject({
      next: 'custard-tarts',
      nextIsNow: true,
      current: ['monastery'],
    })
    expect(show('2027-05-11', '10:30', trip)).toMatchObject({
      next: 'belem-tower',
      current: ['custard-tarts', 'monastery'],
    })
  })
})

describe('when a stop ends', () => {
  const dinnerPastMidnight = changeItem(sample, 'dinner-rossio', {
    time_start: '22:30',
    time_end: '01:00',
    duration: undefined,
  })

  it('ends on the next day when the end time is earlier', () => {
    expect(show('2027-05-12', '00:59', dinnerPastMidnight)).toMatchObject({
      date: '2027-05-12',
      next: 'train-sintra',
      current: ['dinner-rossio'],
    })
    expect(show('2027-05-12', '01:00', dinnerPastMidnight).current).toEqual([])
  })

  it('keeps a stop large that starts just before midnight', () => {
    const trip = changeItem(sample, 'dinner-rossio', {
      time_start: '23:55',
      time_end: '01:00',
    })
    expect(show('2027-05-12', '00:05', trip)).toMatchObject({
      next: 'dinner-rossio',
      nextIsNow: true,
      phase: 'running',
    })
  })

  it('uses the duration when the end time is missing', () => {
    const trip = changeItem(sample, 'monastery', { time_end: undefined })
    expect(show('2027-05-11', '10:59', trip).current).toEqual(['monastery'])
    expect(show('2027-05-11', '11:00', trip).current).toEqual([])
  })

  it('uses the next timed stop when the duration is missing too', () => {
    const trip = changeItem(sample, 'monastery', {
      time_end: undefined,
      duration: undefined,
    })
    expect(show('2027-05-11', '11:09', trip).current).toEqual(['monastery'])
    expect(show('2027-05-11', '11:10', trip).current).toEqual([])
  })

  it('uses midnight when no timed stop follows', () => {
    expect(show('2027-05-12', '23:59').current).toEqual(['early-night'])
    expect(show('2027-05-13', '00:00').current).toEqual([])
  })
})

describe('a change of time zone', () => {
  it('does not use the clock of the phone', () => {
    const now = new Date('2027-05-14T12:05:00Z')
    for (const phone of [PHONE, LISBON, 'America/Lima']) {
      expect(showAt(now, sample, phone)).toMatchObject({
        date: '2027-05-14',
        next: 'checkin-porto',
      })
    }
  })

  it('ends a flight in the zone of the stop after it', () => {
    const trip = changeItem(sample, 'arrive-lisbon', {
      time_start: '07:00',
      time_end: '10:00',
      location: { name: 'Madrid Airport', lat: 40.4983, lng: -3.5676 },
    })
    const landing = instantAt('2027-05-10', '10:00', LISBON)
    const before = new Date(landing.getTime() - 60_000)
    expect(showAt(before, trip).current).toEqual(['arrive-lisbon'])
    expect(showAt(landing, trip).current).toEqual([])
  })

  it('ends a flight on the same date when it lands at an earlier local time', () => {
    const trip = changeItem(sample, 'arrive-lisbon', {
      time_start: '10:00',
      time_end: '09:50',
      location: { name: 'Madrid Airport', lat: 40.4983, lng: -3.5676 },
    })
    expect(show('2027-05-10', '09:49', trip).current).toEqual(['arrive-lisbon'])
    expect(show('2027-05-10', '09:50', trip).current).toEqual([])
  })

  it('shows the flight before the trip until it lands', () => {
    expect(show('2027-05-10', '06:00')).toMatchObject({
      phase: 'running',
      next: 'arrive-lisbon',
      current: ['sample-flight-out'],
    })
    expect(show('2027-05-10', '09:10')).toMatchObject({
      next: 'arrive-lisbon',
      nextIsNow: true,
      current: [],
    })
  })

  it('stays on the day before while the phone at home already shows the first day', () => {
    const now = instantAt('2027-05-10', '00:30', PHONE)
    expect(showAt(now, { ...sample, bookings: [] })).toMatchObject({
      date: '2027-05-09',
      phase: 'before',
      next: 'arrive-lisbon',
    })
  })

  it('handles a stop with no coordinates', () => {
    const trip = changeItem(sample, 'checkin-porto', { location: undefined })
    expect(show('2027-05-14', '13:05', trip)).toMatchObject({
      next: 'checkin-porto',
      nextTime: '13:30',
    })
  })
})

describe('unusual trips', () => {
  it('ignores a cancelled flight before the trip', () => {
    const bookings = sample.bookings?.map((booking) => ({
      ...booking,
      status: 'cancelled' as const,
    }))
    const now = instantAt('2027-05-09', '18:00', PHONE)
    expect(showAt(now, { ...sample, bookings }).next).toBe('arrive-lisbon')
  })

  it('does not add a second stop for a flight during the trip', () => {
    const bookings = sample.bookings?.map((booking) =>
      booking.type === 'flight'
        ? {
            ...booking,
            details: { ...booking.details, departure_time: '2027-05-12T06:00' },
          }
        : booking,
    )
    const trip = { ...sample, bookings }
    expect(show('2027-05-12', '05:00', trip)).toMatchObject({
      next: 'train-sintra',
      current: [],
    })
  })

  it('ignores a flight with no usable departure time', () => {
    const bookings = sample.bookings?.map((booking) =>
      booking.type === 'flight'
        ? { ...booking, details: { ...booking.details, departure_time: '' } }
        : booking,
    )
    const now = instantAt('2027-05-09', '18:00', PHONE)
    expect(showAt(now, { ...sample, bookings }).next).toBe('arrive-lisbon')
  })

  it('has no plan and is not over when the trip has no stops', () => {
    const trip = { ...sample, items: [], bookings: [] }
    expect(show('2027-05-12', '10:00', trip)).toMatchObject({
      phase: 'empty',
      next: undefined,
    })
    expect(show('2027-05-20', '10:00', trip).phase).toBe('over')
  })
})

describe('the marks of the plan', () => {
  const marks = (date: string, time: string) =>
    markStops(sample, instantAt(date, time, LISBON), PHONE)

  it('says "Now" in the first minutes of a stop, as Today does', () => {
    expect(show('2027-05-11', '09:35')).toMatchObject({
      next: 'monastery',
      nextIsNow: true,
    })
    expect(marks('2027-05-11', '09:35')).toEqual({
      nextId: 'monastery',
      nowIds: ['monastery'],
    })
  })

  it('has one stop now and another one next, as Today does', () => {
    expect(marks('2027-05-10', '11:25')).toEqual({
      nextId: 'lunch-market',
      nowIds: ['drop-bags'],
    })
  })

  it('has no stop now before the first one', () => {
    expect(marks('2027-05-11', '07:00')).toEqual({
      nextId: 'monastery',
      nowIds: [],
    })
  })
})
