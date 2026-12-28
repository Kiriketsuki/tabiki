import { describe, expect, it } from 'vitest'
import type { FlightDetails } from '@/domains/booking/models/booking-types'
import { flightText } from '@/domains/today/flight-of-stop'
import { describeToday } from '@/domains/today/today-screen'
import { buildSharedCopy } from '@/domains/sharing/services/shared-copy'
import { mapTripFolder } from '@/domains/trip-data/mappers/type-mapper'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import { instantAt } from '@/shared/clock'
import { changeItem, sampleTrip } from '@test/helpers/sample-trip'

const LISBON = 'Europe/Lisbon'
const HOME = 'Asia/Singapore'
const FLIGHT = 'sample-flight-out'
const LANDING = 'arrive-lisbon'
const DAY = '2027-05-10'
const BEFORE = 'Terminal 2, seat 14A'
const AFTER = 'Arrives at terminal 1'

const ALL: Partial<FlightDetails> = {
  departure_terminal: '2',
  arrival_terminal: '1',
  seat: '14A',
}

function tripWith(details: Partial<FlightDetails>): MappedEntities {
  const trip = sampleTrip()
  return {
    ...trip,
    bookings: trip.bookings.map((booking) =>
      booking.id === FLIGHT
        ? { ...booking, details: { ...booking.details, ...details } }
        : booking,
    ) as MappedEntities['bookings'],
  }
}

/** A flight inside the trip, with one stop for it. */
const dayFlight = (departure: string, arrival: string): MappedEntities =>
  tripWith({
    ...ALL,
    departure_time: `${DAY}T${departure}`,
    arrival_time: `${DAY}T${arrival}`,
  })

const at = (
  trip: MappedEntities,
  time: string,
  { date = DAY, zone = LISBON, phone = LISBON } = {},
) => describeToday(trip, instantAt(date, time, zone), phone)

describe('The words for a flight', () => {
  const leaves = new Date(1000)
  const words = (details: Partial<FlightDetails>, now: number) =>
    flightText({ details, leaves }, new Date(now))

  it.each<[Partial<FlightDetails>, string | undefined, string | undefined]>([
    [ALL, BEFORE, AFTER],
    [{ departure_terminal: '2' }, 'Terminal 2', undefined],
    [{ seat: '14A' }, 'Seat 14A', undefined],
    [{ arrival_terminal: '1' }, undefined, AFTER],
    [{}, undefined, undefined],
    [
      {
        departure_terminal: 'Terminal 2',
        seat: ' Seat 14A ',
        arrival_terminal: 'terminal 1',
      },
      BEFORE,
      AFTER,
    ],
    [{ departure_terminal: ' ', seat: '' }, undefined, undefined],
  ])('hold only what the booking has: %o', (details, before, after) => {
    expect(words(details, 999)).toBe(before)
    expect(words(details, 1000)).toBe(after)
  })
})

describe('The flight on Today', () => {
  it('stands on a flight that leaves before the trip', () => {
    const before = at(tripWith(ALL), '20:00', { date: '2027-05-09' })
    expect(before.next).toMatchObject({ hasItem: false, flight: BEFORE })
  })

  it('shows the arrival terminal in the air and at the landing', () => {
    for (const time of ['08:00', '09:20']) {
      const { next } = at(tripWith(ALL), time)
      expect(next).toMatchObject({ id: LANDING, flight: AFTER })
    }
  })

  it('leaves in the zone of the phone when no stop comes before it', () => {
    const night = { date: '2027-05-09', zone: HOME, phone: HOME }
    const trip = tripWith(ALL)
    expect(at(trip, '23:49', night).next?.flight).toBe(BEFORE)
    expect(at(trip, '23:51', night).next?.flight).toBe(AFTER)
  })

  it('changes at the start of a flight inside the trip', () => {
    const trip = dayFlight('09:10', '10:00')
    expect(at(trip, '09:09').next?.flight).toBe(BEFORE)
    expect(at(trip, '09:10').next).toMatchObject({ id: LANDING, flight: AFTER })
    expect(at(trip, '09:50').current[0].stop.flight).toBe(AFTER)
  })

  it('waits for the flight at a stop on the way to the airport', () => {
    const trip = dayFlight('11:30', '13:00')
    expect(at(trip, '09:30').current[0].stop.flight).toBe(BEFORE)
  })

  it('waits for a late flight that the person moved', () => {
    const late = changeItem(dayFlight('09:10', '12:00'), LANDING, {
      time_start: '10:05',
      time_end: '12:55',
    })
    expect(at(late, '09:40').next).toMatchObject({
      id: LANDING,
      flight: BEFORE,
    })
  })

  it('knows a late flight by the stop for its landing', () => {
    const trip = dayFlight('09:10', '10:00')
    const withLanding = {
      ...trip,
      booking_links: [
        ...trip.booking_links,
        { booking_id: FLIGHT, item_id: 'lunch-market' },
      ],
    }
    const late = changeItem(withLanding, LANDING, {
      time_start: '10:10',
      time_end: '11:00',
    })
    expect(at(late, '10:05').next).toMatchObject({
      id: LANDING,
      flight: BEFORE,
    })
  })

  it('stays away from a stop without a flight', () => {
    const { next } = at(tripWith(ALL), '09:30', { date: '2027-05-11' })
    expect(next?.flight).toBeUndefined()
  })

  it.each([
    [true, BEFORE],
    [false, 'Terminal 2'],
  ])(
    'shows the group the seat only with the booking codes: %s',
    (bookingCodes, text) => {
      const folder = buildSharedCopy(tripWith(ALL), {
        bookingCodes,
        costs: true,
        notes: true,
      })
      expect(JSON.stringify(folder).includes('14A')).toBe(bookingCodes)
      const copy = mapTripFolder(folder, '2027-01-01T00:00:00.000Z')
      const screen = at(copy, '20:00', { date: '2027-05-09' })
      expect(screen.next?.flight).toBe(text)
    },
  )
})
