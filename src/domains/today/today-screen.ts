import { haversineKm } from '@/domains/map/utils/geo'
import { pointOf } from '@/shared/point'
import { stopSign } from '@/shared/stop-sign'
import type { FlightDetails } from '@/domains/booking/models/booking-types'
import { localTime } from '@/shared/clock'
import { isFixedStop } from './fixed-stops'
import { flightText } from './flight-of-stop'
import type { Walk } from '@/domains/route/services/saved-walks'
import { leaveTime } from './leave-time'
import type { LeaveTime } from './leave-time'
import { findNextStop } from './next-stop'
import type { TodayView } from './next-stop'
import { bookingOf, placeOf } from './stop-details'
import type { StopBooking, StopPlace } from './stop-details'
import { resolveZones } from './time-zones'
import { buildTimeline, firstDate, skippedStops } from './timeline'
import type { TodayStop, TodayTrip } from './timeline'
import {
  currentLabel,
  dayAhead,
  dayText,
  endText,
  headlineText,
  nextLabel,
  notesTitle,
  startText,
} from './today-text'

export type ScreenTrip = TodayTrip & {
  readonly trip: { readonly name: string }
}

/** Everything that the screen shows about one stop. */
export interface StopCard {
  readonly id: string
  readonly name: string
  /** The kind of the stop, which is also the name of its symbol. */
  readonly kind: string
  readonly start?: string
  readonly end?: string
  readonly place: StopPlace
  readonly location?: NonNullable<TodayStop['item']>['location']
  readonly booking?: StopBooking
  /** The terminal and the seat of a flight, such as "Terminal 2, seat 14A". */
  readonly flight?: string
  /** False for a flight that only a booking holds. Its ID is then the booking. */
  readonly hasItem: boolean
  readonly isRunning: boolean
  readonly isSkipped: boolean
  readonly isFixed: boolean
  /** A person can walk here from the stop before. Only the next stop says so. */
  readonly isNear?: boolean
}

export interface StopRow {
  readonly stop: StopCard
  /** Missing in the list of stops without a time. */
  readonly time?: string
  readonly tag?: 'Fixed' | 'Skipped'
}

export interface StopList {
  readonly title: string
  readonly rows: readonly StopRow[]
}

export interface TodayScreen {
  /** Today has a day in the plan, but no stop on it. */
  readonly isEmpty: boolean
  /** The date of today in the trip, such as `2027-05-14`. */
  readonly date: string
  readonly day: string
  readonly headline?: string
  readonly current: ReadonlyArray<{
    readonly label: string
    readonly stop: StopCard
  }>
  readonly label?: string
  readonly next?: StopCard
  /** The way on foot to the next stop. Missing when the app is not sure. */
  readonly leave?: LeaveTime
  readonly lists: readonly StopList[]
  readonly notes?: { readonly title: string; readonly text: string }
  /** Both times, when the phone does not show the time of the place. */
  readonly zoneNote?: string
}

/** A longer way in a straight line is no walk for most people. */
const WALK_KM = 2

/** Turns a trip and a moment into the texts of the Today screen. */
export function describeToday(
  trip: ScreenTrip,
  now: Date,
  phoneZone: string,
  walks: readonly Walk[] = [],
): TodayScreen {
  const view = findNextStop(trip, now, phoneZone)
  const tripStart = firstDate(trip)
  return {
    isEmpty: view.phase === 'empty',
    date: view.date,
    day: dayTitle(trip, view.date),
    headline: headlineText(view.phase, view.date, tripStart),
    current: view.current.map((stop) => ({
      label: currentLabel(stop),
      stop: toCard(stop, now, true),
    })),
    label: nextLabel(view, now),
    next: view.next && {
      ...toCard(view.next, now, view.nextIsNow),
      isNear: isNear(trip, view.next, phoneZone),
    },
    leave: leaveTime(trip, view.next, walks, now, phoneZone),
    lists: view.next ? listsOf(trip, view, now, phoneZone) : [],
    notes: notesOf(trip, view),
    zoneNote: zoneNoteOf(trip, view, now, phoneZone),
  }
}

function dayTitle({ trip, days }: ScreenTrip, date: string): string {
  const day = days.find((candidate) => candidate.date === date)
  return day
    ? `Day ${day.day_number} of ${days.length}, ${dayText(date)}`
    : `${trip.name}, ${dayText(date)}`
}

function toCard(stop: TodayStop, now: Date, isRunning = false): StopCard {
  return {
    id: stop.id,
    name: stop.name,
    kind: kindOf(stop),
    start: startText(stop),
    end: endText(stop),
    place: stop.item ? placeOf(stop) : flightPlace(stop),
    location: stop.item?.location,
    booking: bookingOf(stop),
    flight: stop.flight && flightText(stop.flight, now),
    hasItem: stop.item !== undefined,
    isRunning,
    isSkipped: stop.item?.skipped === true,
    isFixed: stop.item !== undefined && isFixedStop(stop.item, stop.bookings),
  }
}

/** Compares the places of the plan. Nobody asks where the phone is. */
function isNear(trip: ScreenTrip, next: TodayStop, phoneZone: string): boolean {
  const stops = buildTimeline(trip, phoneZone)
  const place = stops.findIndex(({ id }) => id === next.id)
  const before = place > 0 ? stops[place - 1] : undefined
  const from = pointOf(before?.item?.location)
  const to = pointOf(next.item?.location)
  if (before?.date !== next.date || !from || !to) return false
  return haversineKm(from, to) <= WALK_KM
}

function kindOf({ item }: TodayStop): string {
  // Only a flight can lie in a booking without a stop.
  return item ? stopSign(item) : 'flight'
}

/** No stop holds a flight before the trip, so the booking names the plane. */
function flightPlace(stop: TodayStop): StopPlace {
  const details = stop.bookings.at(0)?.details as
    | Partial<FlightDetails>
    | undefined
  const plane = [details?.airline, details?.flight_number]
    .filter(Boolean)
    .join(' ')
  return {
    text: [plane && `${plane}.`, 'No airport saved.'].filter(Boolean).join(' '),
    saved: false,
  }
}

function listsOf(
  trip: ScreenTrip,
  view: TodayView,
  now: Date,
  phoneZone: string,
): readonly StopList[] {
  const { next, date } = view
  if (!next) return []
  const planned = buildTimeline(trip, phoneZone)
  const skipped = skippedStops(trip, phoneZone).filter(
    (stop) => !stop.end || stop.end > now,
  )
  const skippedIds = new Set(skipped.map(({ id }) => id))
  const all = [...planned, ...skipped]
  const isToday = next.date <= date

  const after = [
    ...view.later,
    ...all.filter(
      (stop) =>
        stop.date === next.date &&
        stop.id !== next.id &&
        (stop.start ? skippedIds.has(stop.id) : !isToday),
    ),
  ]
  const anyTime = all.filter(
    (stop) => isToday && !stop.start && stop.date === date,
  )
  const following = all.find((stop) => stop.date > next.date)?.date
  const upcoming =
    isToday && after.length === 0
      ? all.filter((stop) => stop.date === following)
      : []

  const toRows = (stops: readonly TodayStop[], untimed?: string) =>
    [...stops].sort(byTime).map((stop) => toRow(stop, now, skippedIds, untimed))
  return [
    {
      title: 'Skipped today',
      rows: toRows(isToday ? [] : skipped.filter((stop) => stop.date === date)),
    },
    { title: 'After that', rows: toRows(after, 'Any time') },
    {
      title: 'Any time today',
      rows: toRows(anyTime.filter(({ id }) => id !== next.id)),
    },
    {
      title: following ? dayAhead(following, date) : '',
      rows: toRows(upcoming, 'Any time'),
    },
  ].filter(({ rows }) => rows.length > 0)
}

function toRow(
  stop: TodayStop,
  now: Date,
  skippedIds: ReadonlySet<string>,
  untimed: string | undefined,
): StopRow {
  const card = toCard(stop, now)
  return {
    stop: card,
    time: startText(stop) ?? untimed,
    tag: skippedIds.has(stop.id)
      ? 'Skipped'
      : card.isFixed
        ? 'Fixed'
        : undefined,
  }
}

function byTime(a: TodayStop, b: TodayStop): number {
  const start = (stop: TodayStop): number =>
    stop.start?.getTime() ?? Number.MAX_SAFE_INTEGER
  return (
    start(a) - start(b) || (a.item?.sort_order ?? 0) - (b.item?.sort_order ?? 0)
  )
}

/** The notes of today, or of the day of the next stop when today has no more. */
function notesOf(trip: ScreenTrip, view: TodayView): TodayScreen['notes'] {
  const { date, next, phase } = view
  if (!next) return undefined
  const days = [...trip.days].sort((a, b) => a.date.localeCompare(b.date))
  const today = days.find((day) => day.date === date)
  // A flight before the trip has no day of its own, so the first day counts.
  const ahead = days.find((day) => day.date >= next.date)
  const candidates =
    phase === 'running' && today
      ? [today]
      : phase === 'empty'
        ? [today, ahead]
        : [ahead]
  const day = candidates.find((candidate) => candidate?.body.trim())
  return day && { title: notesTitle(day.date, date), text: day.body.trim() }
}

function zoneNoteOf(
  trip: ScreenTrip,
  view: TodayView,
  now: Date,
  phoneZone: string,
): string | undefined {
  if (view.phase === 'over') return undefined
  const today = trip.days.find((day) => day.date === view.date)
  const stop =
    view.current.at(0) ??
    (view.next && view.next.date <= view.date ? view.next : undefined)
  const zone =
    stop?.zone ??
    (today && resolveZones(trip, phoneZone).days.get(today.id)?.end)
  if (!zone) return undefined
  const here = localTime(now, zone)
  const phone = localTime(now, phoneZone)
  return here === phone
    ? undefined
    : `Local time is ${here}. Your phone says ${phone}.`
}
