import { describe, expect, it } from 'vitest'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedRoute } from '@/domains/route/models/persisted'
import { routeFromRow, routeToRow } from '@/domains/route/mappers/row-fns'
import { HaversineService } from '@/domains/route/services/HaversineService'
import { joinsStops } from '@/domains/route/services/route-ends'
import { followedTripId } from '@/domains/sharing/models/followed-trip'

type Position = [number, number]
const HOTEL: Position = [-9.1394, 38.7139]
const MARKET: Position = [-9.1459, 38.707]
/** A road about 80 meters from the hotel. */
const ROAD: Position = [-9.1385, 38.7139]
/** A place about 160 meters from the hotel. */
const CORNER: Position = [-9.1412, 38.7139]
/** A place about 900 meters from the hotel. */
const SQUARE: Position = [-9.1497, 38.7139]

const stop = ([lng, lat]: Position): PersistedItem => ({
  id: 'stop',
  day_id: 'day',
  type: 'activity',
  name: 'Stop',
  sort_order: 0,
  location: { name: 'Stop', lat, lng },
})
const NO_PLACE: PersistedItem = { ...stop(HOTEL), location: { name: 'Stop' } }

function line(change: Partial<PersistedRoute> = {}): PersistedRoute {
  return {
    id: 'trip:a:b',
    trip_id: 'trip',
    from_item_id: 'a',
    to_item_id: 'b',
    from_day_id: 'day',
    to_day_id: 'day',
    mode: 'walk',
    mode_override: false,
    distance_m: new HaversineService().distanceMeters(
      { lng: HOTEL[0], lat: HOTEL[1] },
      { lng: MARKET[0], lat: MARKET[1] },
    ),
    duration_s: 600,
    geometry: null,
    source: 'haversine',
    cross_day: false,
    stale: false,
    created_at: '2027-01-01',
    updated_at: '2027-01-01',
    ...change,
  }
}
const alongRoads = (ends?: readonly [Position, Position]) =>
  line({
    source: 'ors',
    geometry: {
      type: 'LineString',
      coordinates: [ROAD, MARKET],
      ...(ends && { ends }),
    },
  })

describe('joinsStops', () => {
  it.each([
    ['a straight line', line()],
    ['a line along the roads', alongRoads([HOTEL, MARKET])],
  ])('notices a small move of a stop for %s', (_, route) => {
    const stored = routeFromRow(routeToRow(route) as never)
    expect(joinsStops(stored, stop(HOTEL), stop(MARKET))).toBe(true)
    expect(joinsStops(stored, stop(CORNER), stop(MARKET))).toBe(false)
    expect(joinsStops(stored, stop(HOTEL), stop(CORNER))).toBe(false)
    expect(joinsStops(stored, stop(MARKET), stop(CORNER))).toBe(false)
  })

  it('notices only a large move for a line of an older version', () => {
    const older = alongRoads()
    expect(joinsStops(older, stop(HOTEL), stop(MARKET))).toBe(true)
    expect(joinsStops(older, stop(CORNER), stop(MARKET))).toBe(true)
    expect(joinsStops(older, stop(SQUARE), stop(MARKET))).toBe(false)
    expect(joinsStops(older, stop(HOTEL), stop(SQUARE))).toBe(false)
  })

  it('keeps the line of a followed trip whose stop has no coordinates', () => {
    expect(joinsStops(line(), NO_PLACE, stop(MARKET))).toBe(false)
    expect(
      joinsStops(
        line({ trip_id: followedTripId('a'.repeat(32)) }),
        NO_PLACE,
        stop(MARKET),
      ),
    ).toBe(true)
  })
})
