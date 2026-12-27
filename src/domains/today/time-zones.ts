import tzLookup from '@photostructure/tz-lookup'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { instantAt, isTimeZone } from '@/shared/clock'

export interface ZoneDay {
  readonly id: string
  readonly date: string
  readonly cities?: readonly string[]
}

export interface ZoneStop {
  readonly id: string
  readonly day_id: string
  readonly sort_order: number
  readonly time_start?: string
  readonly category?: string
  readonly location?: { readonly lat?: number; readonly lng?: number }
}

export interface ZonePlace {
  readonly name: string
  readonly lat: number
  readonly lng: number
  readonly time_zone?: unknown
}

export interface ZoneTrip<Day extends ZoneDay = ZoneDay> {
  readonly days: readonly Day[]
  readonly items: readonly ZoneStop[]
  readonly destinations: readonly ZonePlace[]
}

export interface TripZones {
  /** The zone of each stop, by the ID of the stop. */
  readonly stops: ReadonlyMap<string, string>
  /** The zones where each day starts and ends, by the ID of the day. */
  readonly days: ReadonlyMap<string, DayZones>
}

export interface DayZones {
  readonly start: string
  readonly end: string
}

export interface Point {
  readonly lat: number
  readonly lng: number
}

/** Timed stops by start time, then stops without a time, as the plan shows them. */
export function compareStops(
  a: Pick<ZoneStop, 'time_start' | 'sort_order'>,
  b: Pick<ZoneStop, 'time_start' | 'sort_order'>,
): number {
  if (a.time_start && b.time_start && a.time_start !== b.time_start) {
    return a.time_start < b.time_start ? -1 : 1
  }
  if (Boolean(a.time_start) !== Boolean(b.time_start)) {
    return a.time_start ? -1 : 1
  }
  return a.sort_order - b.sort_order
}

/** Finds the zone of every stop and day. Section 7 of the F6.2 design sets the order. */
export function resolveZones(trip: ZoneTrip, phoneZone: string): TripZones {
  const stopZones = new Map<string, string>()
  const dayZones = new Map<string, DayZones>()

  for (const day of trip.days) {
    const stops = trip.items
      .filter((item) => item.day_id === day.id)
      .sort(compareStops)
    const zones = stops.map((stop, index) => {
      const point = pointOf(stop.location) ?? nearbyPoint(stops, index)
      return zoneAt(point, day, trip.destinations, phoneZone)
    })
    stops.forEach((stop, index) => stopZones.set(stop.id, zones[index]))

    const timed = zones.filter((_zone, index) => stops[index].time_start)
    const route = timed.length > 0 ? timed : zones
    const dayZone = zoneAt(undefined, day, trip.destinations, phoneZone)
    dayZones.set(day.id, {
      start: route[0] ?? dayZone,
      end: route.at(-1) ?? dayZone,
    })
  }
  return { stops: stopZones, days: dayZones }
}

/**
 * Finds the day of the trip that runs at `now`. After a flight west there are
 * hours when the old date is over and the new one has not started. The old day
 * then stays. After a flight east two dates run together, and the old day wins.
 */
export function findToday<Day extends ZoneDay>(
  trip: ZoneTrip<Day>,
  now: Date,
  phoneZone: string,
): Day | undefined {
  const zones = resolveZones(trip, phoneZone)
  const days = [...trip.days]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day) => {
      const zone = zones.days.get(day.id) ?? {
        start: phoneZone,
        end: phoneZone,
      }
      const nextDate = addDaysISO(day.date, 1)
      return {
        day,
        nextDate,
        start: instantAt(day.date, '00:00', zone.start),
        end: instantAt(nextDate, '00:00', zone.end),
      }
    })

  const running = days.find(({ start, end }) => start <= now && now < end)
  if (running) return running.day

  return days.find(({ end, nextDate }, index) => {
    const next = days.at(index + 1)
    return next?.day.date === nextDate && end <= now && now < next.start
  })?.day
}

function zoneAt(
  point: Point | undefined,
  day: ZoneDay,
  destinations: readonly ZonePlace[],
  phoneZone: string,
): string {
  const city = cityOf(day, destinations, point)
  if (isTimeZone(city?.time_zone)) return city.time_zone
  return (
    zoneOfPoint(point) ??
    zoneOfPoint(pointOf(city)) ??
    zoneOfPoint(pointOf(destinations.at(0))) ??
    phoneZone
  )
}

/** A day can have two cities. The nearest one to the stop then counts. */
function cityOf(
  day: ZoneDay,
  destinations: readonly ZonePlace[],
  point: Point | undefined,
): ZonePlace | undefined {
  const cities = (day.cities ?? []).flatMap((name) =>
    destinations.filter((place) => sameName(place.name, name)),
  )
  if (!point) return cities.at(0)
  return [...cities].sort((a, b) => distance(point, a) - distance(point, b))[0]
}

/**
 * The place of the previous stop, then of the next stop. A flight ends the
 * search, because the stops behind it can be in another zone.
 */
function nearbyPoint(
  stops: readonly ZoneStop[],
  index: number,
): Point | undefined {
  const before = stops.slice(0, index).reverse()
  const after = stops.slice(index + 1)
  const flightBefore = before.findIndex(isFlight)
  const flightAfter = after.findIndex(isFlight)
  const sameSide = flightBefore < 0 ? before : before.slice(0, flightBefore)
  const untilFlight = flightAfter < 0 ? after : after.slice(0, flightAfter + 1)
  return firstPoint([...sameSide, ...untilFlight, ...before])
}

function firstPoint(stops: readonly ZoneStop[]): Point | undefined {
  return stops.map((stop) => pointOf(stop.location)).find(Boolean)
}

function isFlight(stop: ZoneStop): boolean {
  return stop.category === 'flight'
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/** The trip form stores 0, 0 for a place that it does not know. */
export function pointOf(
  place: { readonly lat?: number; readonly lng?: number } | undefined,
): Point | undefined {
  const { lat, lng } = place ?? {}
  if (typeof lat !== 'number' || typeof lng !== 'number') return undefined
  const onGlobe = Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  return onGlobe && (lat !== 0 || lng !== 0) ? { lat, lng } : undefined
}

function zoneOfPoint(point: Point | undefined): string | undefined {
  if (!point) return undefined
  const zone = tzLookup(point.lat, point.lng)
  return isTimeZone(zone) ? zone : undefined
}

/** Compares distances only. The result has no unit. */
function distance(a: Point, b: Point): number {
  const degreesEast = Math.abs(a.lng - b.lng)
  const shortWay = Math.min(degreesEast, 360 - degreesEast)
  const east = shortWay * Math.cos((a.lat * Math.PI) / 180)
  return Math.hypot(a.lat - b.lat, east)
}
