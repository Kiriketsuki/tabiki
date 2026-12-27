import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { utcOffset } from '@/shared/clock'
import { toBlocks } from './day-minutes'
import { hasBooking, isFixedStop } from './fixed-stops'
import { moveStops } from './move-stops'
import type { DayPlan, MovedDay, Move } from './move-stops'
import type { QuickChange } from './services/QuickChangeService'
import { bookingsOf, buildTimeline, isTimed, skippedStops } from './timeline'
import type { TodayTrip } from './timeline'
import { durationText } from './today-text'

/** What the service stores. The caller adds the trip and the date of today. */
export type ChangeToSave = Pick<QuickChange, 'label' | 'changed'>

export interface PreparedChange {
  readonly change: ChangeToSave
  /** What the bar says after the save. */
  readonly savedText: string
}

/** One line of the list "New times". Without `to`, the stop keeps its time. */
export interface PreviewRow {
  readonly id: string
  readonly name: string
  readonly from: string
  readonly to?: string
  readonly hint?: string
}

export interface MovePreview {
  readonly rows: readonly PreviewRow[]
  /** The planner moves a fixed stop on purpose. */
  readonly warning?: string
  readonly problem?: {
    readonly kind: 'clash' | 'no-room'
    readonly text: string
  }
  /** The one stop that solves the clash when the planner skips it. */
  readonly solution?: PreparedChange & { readonly button: string }
  /** Missing when a stop has no room today. */
  readonly change?: ChangeToSave
  readonly savedText?: string
}

export interface StopChoice {
  readonly id: string
  readonly name: string
  readonly start: string
}

/** Calculates a move and the words of its sheet. It stores nothing. */
export function previewMove(
  trip: TodayTrip,
  move: Move,
  phoneZone: string,
): MovePreview {
  const day = dayOf(trip, move.stopId, phoneZone)
  const result = moveStops(day.plan, move)
  const label = moveLabel(trip, move)
  const common = {
    rows: rowsOf(day, move, result),
    warning: result.movesFixedStop
      ? 'This time is fixed. Move it only if the booking changed.'
      : undefined,
  }
  const [noRoomId] = result.noRoom
  if (noRoomId) {
    const text = `No room today. ${nameOf(trip, noRoomId)} would end after midnight.`
    return { ...common, problem: { kind: 'no-room', text } }
  }
  return {
    ...common,
    problem: clashOf(trip, result),
    solution: solutionOf(trip, day.plan, move, result, label),
    change: { label, changed: result.changes },
    savedText: `Saved. ${countStops(result.changes.length)} moved.`,
  }
}

export function skipChange(trip: TodayTrip, id: string): PreparedChange {
  const item = itemOf(trip, id)
  return {
    change: {
      label: `${item.name} skipped`,
      changed: [{ id, skipped: true }],
    },
    savedText: hasBooking(item, bookingsOf(trip, id))
      ? 'Skipped. The booking still stands.'
      : 'Skipped.',
  }
}

export function unskipChange(trip: TodayTrip, id: string): PreparedChange {
  return {
    change: {
      label: `${nameOf(trip, id)} put back`,
      changed: [{ id, skipped: false }],
    },
    savedText: 'The stop is back in the plan.',
  }
}

/** The stops of the day behind which this stop can go. */
export function laterStops(
  trip: TodayTrip,
  id: string,
  phoneZone: string,
): readonly StopChoice[] {
  const { blocks } = dayOf(trip, id, phoneZone)
  const index = blocks.findIndex(({ stop }) => stop.id === id)
  return blocks.slice(index + 1).map(({ stop }) => ({
    id: stop.id,
    name: nameOf(trip, stop.id),
    start: stop.time_start ?? '',
  }))
}

interface Day {
  readonly trip: TodayTrip
  readonly plan: DayPlan
  readonly blocks: ReturnType<typeof toBlocks>
}

/** The day of a stop in the form that the rule for the moved stops needs. */
function dayOf(trip: TodayTrip, stopId: string, phoneZone: string): Day {
  const dayId = itemOf(trip, stopId).day_id
  const stops = trip.items.filter((item) => item.day_id === dayId)
  const all = [
    ...buildTimeline(trip, phoneZone),
    ...skippedStops(trip, phoneZone),
  ]
  const utcOffsets = new Map(
    all.filter(isTimed).map((stop) => [
      stop.id,
      {
        start: utcOffset(stop.start, stop.zone),
        end: utcOffset(stop.end, stop.endZone ?? stop.zone),
      },
    ]),
  )
  const bookings = new Map(
    stops.map((item) => [item.id, bookingsOf(trip, item.id)]),
  )
  const plan = { stops, bookings, utcOffsets }
  return { trip, plan, blocks: toBlocks(stops, utcOffsets) }
}

function rowsOf(
  { trip, plan, blocks }: Day,
  move: Move,
  result: MovedDay,
): readonly PreviewRow[] {
  const changes = new Map(result.changes.map((change) => [change.id, change]))
  const isShown = (id: string): boolean => changes.has(id)
  const lastMoved = blocks.findLastIndex(({ stop }) => isShown(stop.id))
  const clashIds = new Set(result.clashes.map(({ stopId }) => stopId))
  return blocks
    .filter(
      ({ stop }, index) =>
        isShown(stop.id) || clashIds.has(stop.id) || index === lastMoved + 1,
    )
    .map(({ stop }) => {
      const change = changes.get(stop.id)
      const item = itemOf(trip, stop.id)
      const isFixed = isFixedStop(item, plan.bookings?.get(stop.id) ?? [])
      const onlyEnd = move.kind === 'longer' && stop.id === move.stopId
      const suffix = onlyEnd ? ', end' : isFixed ? ', fixed' : ''
      return {
        id: stop.id,
        name: `${item.name}${suffix}`,
        from: (onlyEnd ? stop.time_end : stop.time_start) ?? '',
        to: onlyEnd ? change?.time_end : change?.time_start,
        hint: result.checkTimetable.includes(stop.id)
          ? 'Check the timetable'
          : undefined,
      }
    })
}

function clashOf(
  trip: TodayTrip,
  { clashes }: MovedDay,
): MovePreview['problem'] {
  const [clash] = clashes
  if (!clash) return undefined
  const late = durationText(clash.minutesLate)
  return {
    kind: 'clash',
    text: `You reach ${nameOf(trip, clash.stopId)} about ${late} late. Its time is fixed.`,
  }
}

function solutionOf(
  trip: TodayTrip,
  plan: DayPlan,
  move: Move,
  { skipToSolve }: MovedDay,
  label: string,
): MovePreview['solution'] {
  if (!skipToSolve) return undefined
  const name = nameOf(trip, skipToSolve)
  const stops = plan.stops.map((stop) =>
    stop.id === skipToSolve ? { ...stop, skipped: true } : stop,
  )
  const { changes } = moveStops({ ...plan, stops }, move)
  return {
    button: `Skip ${name}`,
    change: {
      label: `${label}, ${name} skipped`,
      changed: [...changes, { id: skipToSolve, skipped: true }],
    },
    savedText: `Saved. ${countStops(changes.length)} moved, 1 skipped.`,
  }
}

function moveLabel(trip: TodayTrip, move: Move): string {
  const name = nameOf(trip, move.stopId)
  if (move.kind === 'after')
    return `${name} after ${nameOf(trip, move.afterId)}`
  return `${name} ${durationText(move.minutes)} ${move.kind}`
}

function countStops(count: number): string {
  return count === 1 ? '1 stop' : `${count} stops`
}

function nameOf(trip: TodayTrip, id: string): string {
  return itemOf(trip, id).name
}

function itemOf(trip: TodayTrip, id: string): PersistedItem {
  const item = trip.items.find((candidate) => candidate.id === id)
  if (!item) throw new RangeError(`Stop ${id} is not in this trip.`)
  return item
}

/** The planner decides whether the app may move this stop by itself. */
export function fixChange(
  trip: TodayTrip,
  id: string,
  fixed: boolean,
): PreparedChange {
  const name = nameOf(trip, id)
  return {
    change: {
      label: fixed ? `${name} has a fixed time` : `${name} can move`,
      changed: [{ id, fixed }],
    },
    savedText: fixed ? 'The time is fixed.' : 'The stop can move.',
  }
}

/** Adds what a stop lacks. An empty field changes nothing. */
export function detailsChange(
  trip: TodayTrip,
  id: string,
  { time, place }: { readonly time: string; readonly place: string },
): PreparedChange | undefined {
  const item = itemOf(trip, id)
  const text = place.trim()
  if (!time && !text) return undefined
  return {
    change: {
      label: `${item.name} has new details`,
      changed: [
        {
          id,
          ...(time ? { time_start: time } : {}),
          ...(text ? { location: { ...item.location, name: text } } : {}),
        },
      ],
    },
    savedText: 'Saved.',
  }
}
