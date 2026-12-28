import { describe, expect, it } from 'vitest'
import { findToday, resolveZones } from '@/domains/today/time-zones'
import type { ZoneDay, ZonePlace, ZoneStop } from '@/domains/today/time-zones'

const PHONE = 'America/Lima'
const LISBON = { lat: 38.7223, lng: -9.1393 }
const PORTO = { lat: 41.1579, lng: -8.6291 }
const MADRID = { lat: 40.4168, lng: -3.7038 }
const SINGAPORE = { lat: 1.3521, lng: 103.8198 }

function day(overrides: Partial<ZoneDay> = {}): ZoneDay {
  return { id: 'd1', date: '2027-05-10', cities: ['Lisbon'], ...overrides }
}

function stop(id: string, overrides: Partial<ZoneStop> = {}): ZoneStop {
  return { id, day_id: 'd1', sort_order: 0, ...overrides }
}

function at(place: { lat: number; lng: number }): Partial<ZoneStop> {
  return { location: place }
}

function zoneOf(
  id: string,
  trip: {
    days?: readonly ZoneDay[]
    items: readonly ZoneStop[]
    destinations?: readonly ZonePlace[]
  },
): string | undefined {
  return resolveZones(
    { days: [day()], destinations: [], ...trip },
    PHONE,
  ).stops.get(id)
}

describe('the zone of a stop', () => {
  it.each([
    ['Lisbon', 'Europe/Lisbon'],
    [[7, 'Lisbon', { name: 'Porto' }], 'Europe/Lisbon'],
    [7, 'Asia/Singapore'],
  ] as const)('reads the names in %j', (cities, expected) => {
    const zone = zoneOf('a', {
      days: [day({ cities } as unknown as ZoneDay)],
      items: [stop('a')],
      destinations: [
        { name: 'Singapore', ...SINGAPORE },
        { name: 'Lisbon', ...LISBON },
      ],
    })
    expect(zone).toBe(expected)
  })

  it('1. time_zone on the destination that matches the city of the day', () => {
    const zone = zoneOf('a', {
      items: [stop('a', at(LISBON))],
      destinations: [
        { name: ' lisbon ', ...LISBON, time_zone: 'Atlantic/Azores' },
      ],
    })
    expect(zone).toBe('Atlantic/Azores')
  })

  it('2. the coordinates of the stop', () => {
    const zone = zoneOf('a', {
      items: [stop('a', at(MADRID))],
      destinations: [{ name: 'Lisbon', ...LISBON }],
    })
    expect(zone).toBe('Europe/Madrid')
  })

  it('3. the coordinates of the previous stop, then of the next stop', () => {
    const items = [
      stop('first', { sort_order: 0 }),
      stop('lisbon', { sort_order: 1, ...at(LISBON) }),
      stop('middle', { sort_order: 2 }),
      stop('madrid', { sort_order: 3, ...at(MADRID) }),
    ]
    expect(zoneOf('middle', { items })).toBe('Europe/Lisbon')
    expect(zoneOf('first', { items })).toBe('Europe/Lisbon')
  })

  it('4. the coordinates of the destination that matches the city, then of the first destination', () => {
    const items = [stop('a')]
    const destinations = [
      { name: 'Singapore', ...SINGAPORE },
      { name: 'Lisbon', ...LISBON },
    ]
    expect(zoneOf('a', { items, destinations })).toBe('Europe/Lisbon')
    expect(
      zoneOf('a', { items, destinations, days: [day({ cities: ['Sintra'] })] }),
    ).toBe('Asia/Singapore')
  })

  it('5. the zone of the phone', () => {
    expect(zoneOf('a', { items: [stop('a')] })).toBe(PHONE)
  })

  it('does not use a stop of another day', () => {
    const zone = zoneOf('a', {
      days: [day(), day({ id: 'd2', date: '2027-05-11' })],
      items: [stop('a'), stop('b', { day_id: 'd2', ...at(MADRID) })],
    })
    expect(zone).toBe(PHONE)
  })

  it('does not take the zone of the departure for a stop after a flight', () => {
    const items = [
      stop('flight', {
        time_start: '09:00',
        category: 'flight',
        ...at(SINGAPORE),
      }),
      stop('taxi', { time_start: '16:00' }),
      stop('hotel', { time_start: '17:00', ...at(LISBON) }),
    ]
    expect(zoneOf('taxi', { items })).toBe('Europe/Lisbon')
  })

  it('sorts the stops by time, as the plan does', () => {
    const items = [
      stop('late', { sort_order: 0, time_start: '20:00', ...at(MADRID) }),
      stop('noon', { sort_order: 1, time_start: '12:00' }),
      stop('early', { sort_order: 2, time_start: '09:00', ...at(LISBON) }),
    ]
    expect(zoneOf('noon', { items })).toBe('Europe/Lisbon')
  })

  it('ignores a time_zone that does not exist', () => {
    const zone = zoneOf('a', {
      items: [stop('a', at(LISBON))],
      destinations: [{ name: 'Lisbon', ...LISBON, time_zone: 'Lisbon time' }],
    })
    expect(zone).toBe('Europe/Lisbon')
  })

  it.each([
    ['0, 0, which the trip form stores for an unknown place', 0, 0],
    ['outside the globe', 123, 500],
    ['not a number', Number.NaN, 4],
  ])('ignores coordinates that are %s', (_name, lat, lng) => {
    const zone = zoneOf('a', {
      items: [stop('a', at({ lat, lng }))],
      destinations: [{ name: 'Lisbon', ...LISBON }],
    })
    expect(zone).toBe('Europe/Lisbon')
  })

  it('takes the nearest city when a day has two', () => {
    const trip = {
      days: [day({ cities: ['Singapore', 'Lisbon'] })],
      items: [
        stop('home', { sort_order: 0, ...at(SINGAPORE) }),
        stop('away', { sort_order: 1, ...at(PORTO) }),
      ],
      destinations: [
        { name: 'Singapore', ...SINGAPORE, time_zone: 'Asia/Singapore' },
        { name: 'Lisbon', ...LISBON, time_zone: 'Europe/Lisbon' },
      ],
    }
    expect(zoneOf('home', trip)).toBe('Asia/Singapore')
    expect(zoneOf('away', trip)).toBe('Europe/Lisbon')
  })

  it('leaves out a city without coordinates when it looks for the nearest', () => {
    const trip = {
      days: [day({ cities: ['Unknown', 'Lisbon'] })],
      items: [stop('away', at(PORTO))],
      destinations: [
        { name: 'Unknown', time_zone: 'Asia/Singapore' },
        { name: 'Lisbon', ...LISBON, time_zone: 'Europe/Lisbon' },
      ],
    }
    expect(zoneOf('away', trip)).toBe('Europe/Lisbon')
  })
})

describe('the day that is today', () => {
  function todayAt(
    moment: string,
    days: readonly ZoneDay[],
    items: readonly ZoneStop[],
  ): string | undefined {
    const trip = { days, items, destinations: [] }
    return findToday(trip, new Date(moment), PHONE)?.id
  }

  const home = day({ id: 'home', date: '2027-05-09' })
  const away = day({ id: 'away', date: '2027-05-10' })

  it('marks the right day at 07:00 in Singapore', () => {
    const items = [
      stop('a', { day_id: 'home', ...at(SINGAPORE) }),
      stop('b', { day_id: 'away', ...at(SINGAPORE) }),
    ]
    expect(todayAt('2027-05-09T23:00:00Z', [home, away], items)).toBe('away')
    expect(todayAt('2027-05-09T15:59:00Z', [home, away], items)).toBe('home')
  })

  it('has no day before the trip, after the trip and between two dates', () => {
    const items = [
      stop('a', { day_id: 'home', ...at(LISBON) }),
      stop('b', { day_id: 'late', ...at(LISBON) }),
    ]
    const late = day({ id: 'late', date: '2027-05-12' })
    expect(todayAt('2027-05-08T22:59:00Z', [home, late], items)).toBeUndefined()
    expect(todayAt('2027-05-10T12:00:00Z', [home, late], items)).toBeUndefined()
    expect(todayAt('2027-05-12T23:00:00Z', [home, late], items)).toBeUndefined()
  })

  it('stays on the old day until the new day starts at a place further west', () => {
    const items = [
      stop('a', { day_id: 'home', ...at(SINGAPORE) }),
      stop('b', { day_id: 'away', ...at(LISBON) }),
    ]
    expect(todayAt('2027-05-09T20:00:00Z', [home, away], items)).toBe('home')
    expect(todayAt('2027-05-09T23:00:00Z', [home, away], items)).toBe('away')
  })

  it('stays on the old day until it ends when the next place is further east', () => {
    const items = [
      stop('a', { day_id: 'home', ...at(LISBON) }),
      stop('b', { day_id: 'away', ...at(SINGAPORE) }),
    ]
    expect(todayAt('2027-05-09T18:00:00Z', [home, away], items)).toBe('home')
    expect(todayAt('2027-05-09T23:00:00Z', [home, away], items)).toBe('away')
  })

  it('works for a day with no stops', () => {
    const found = findToday(
      {
        days: [home],
        items: [],
        destinations: [{ name: 'Lisbon', ...LISBON }],
      },
      new Date('2027-05-08T23:30:00Z'),
      PHONE,
    )
    expect(found?.id).toBe('home')
  })
})
