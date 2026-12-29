import { startText } from './today-text'
import { buildTimeline, skippedStops } from './timeline'
import type { TodayStop, TodayTrip } from './timeline'

/** What a person of the group last saw of one stop. */
export interface SeenStop {
  readonly id: string
  readonly name: string
  readonly date: string
  /** As the page shows it. Missing for a stop without a time. */
  readonly time?: string
  /** The real moment of the start, in milliseconds. */
  readonly at?: number
  readonly place?: string
  readonly isSkipped: boolean
}

export type PlanChange =
  | { readonly kind: 'removed' | 'skipped' | 'back'; readonly now: SeenStop }
  | { readonly kind: 'moved'; readonly now: SeenStop; readonly was: SeenStop }
  | { readonly kind: 'new' | 'place'; readonly now: SeenStop }

export const SEEN_PLAN_PREFIX = 'tabiki:seen-plan:'
/** A lost stop comes first, because a person could go there for nothing. */
const RANK: Readonly<Record<PlanChange['kind'], number>> = {
  removed: 0,
  skipped: 0,
  back: 1,
  moved: 1,
  new: 2,
  place: 2,
}
/** A stop that loses its time has no distance, so it counts as a large move. */
const WHOLE_DAY_MS = 24 * 60 * 60_000

/** The plan as the page shows it now. */
export function planOf(
  trip: TodayTrip,
  phoneZone: string,
): readonly SeenStop[] {
  const toSeen = (isSkipped: boolean) => (stop: TodayStop) => ({
    id: stop.id,
    name: stop.name,
    date: stop.date,
    time: startText(stop),
    at: stop.start?.getTime(),
    place: placeText(stop),
    isSkipped,
  })
  return [
    ...buildTimeline(trip, phoneZone).map(toSeen(false)),
    ...skippedStops(trip, phoneZone).map(toSeen(true)),
  ]
}

function placeText({ item }: TodayStop): string | undefined {
  const { name, address } = item?.location ?? {}
  return address?.trim() || name?.trim() || undefined
}

/** All that a comparison needs. */
export interface Comparison {
  readonly seen: readonly SeenStop[]
  readonly plan: readonly SeenStop[]
  /**
   * The bookings that the trip still holds. A flight before the trip is only a
   * booking, and it leaves the page when the planner adds an earlier day.
   */
  readonly bookingIds: ReadonlySet<string>
  /** The dates that count, the first one is today. */
  readonly dates: readonly string[]
  readonly now: Date
}

/**
 * What changed on the dates that count. A note, a price, a new name and the order
 * inside a day show nothing. The first date comes first, and then the change that
 * matters most.
 */
export function planChanges(comparison: Comparison): readonly PlanChange[] {
  const { dates, now } = comparison
  return allChanges(comparison)
    .filter((change) => isAhead(change, dates, now))
    .sort(
      (a, b) =>
        dayOf(a, dates) - dayOf(b, dates) ||
        RANK[a.kind] - RANK[b.kind] ||
        moveOf(b) - moveOf(a) ||
        (a.now.at ?? 0) - (b.now.at ?? 0),
    )
}

/**
 * The plan to compare with after a tap on "Seen". A change that was not on the page
 * keeps its old entry, so it shows when its day comes near.
 */
export function planAfterSeen(
  comparison: Comparison,
  readIds: ReadonlySet<string>,
): readonly SeenStop[] {
  const { seen, plan, bookingIds, dates, now } = comparison
  const waiting = new Set(
    allChanges(comparison)
      .filter((change) => !readIds.has(change.now.id))
      .filter((change) => !isOver(change, dates, now))
      .map((change) => change.now.id),
  )
  const planIds = new Set(plan.map(({ id }) => id))
  return [
    ...plan.filter(({ id }) => !waiting.has(id)),
    ...seen.filter(
      ({ id }) => waiting.has(id) || (!planIds.has(id) && bookingIds.has(id)),
    ),
  ]
}

function allChanges({
  seen,
  plan,
  bookingIds,
}: Comparison): readonly PlanChange[] {
  const before = new Map(seen.map((stop) => [stop.id, stop]))
  const planIds = new Set(plan.map(({ id }) => id))
  return [
    ...seen
      .filter(({ id, isSkipped }) => !isSkipped && !planIds.has(id))
      .filter(({ id }) => !bookingIds.has(id))
      .map((stop): PlanChange => ({ kind: 'removed', now: stop })),
    ...plan.flatMap((stop) => changeOf(before.get(stop.id), stop) ?? []),
  ]
}

function changeOf(
  was: SeenStop | undefined,
  now: SeenStop,
): PlanChange | undefined {
  if (!was) return now.isSkipped ? undefined : { kind: 'new', now }
  if (was.isSkipped !== now.isSkipped) {
    return { kind: now.isSkipped ? 'skipped' : 'back', now }
  }
  if (now.isSkipped) return undefined
  if (was.date !== now.date || was.time !== now.time) {
    return { kind: 'moved', now, was }
  }
  return was.place !== now.place && now.place
    ? { kind: 'place', now }
    : undefined
}

const stopsOf = (change: PlanChange): readonly SeenStop[] =>
  change.kind === 'moved' ? [change.now, change.was] : [change.now]

/** A stop that is over, before and after the change, helps nobody any more. */
function isAhead(
  change: PlanChange,
  dates: readonly string[],
  now: Date,
): boolean {
  return stopsOf(change).some(
    ({ date, at }) => dates.includes(date) && (at ?? Infinity) > now.getTime(),
  )
}

/** Nobody needs a change of a past day, or of a stop that is over. */
function isOver(
  change: PlanChange,
  [today]: readonly string[],
  now: Date,
): boolean {
  return stopsOf(change).every(
    ({ date, at }) => date < today || (at ?? Infinity) <= now.getTime(),
  )
}

function dayOf(change: PlanChange, dates: readonly string[]): number {
  const days = stopsOf(change)
    .map(({ date }) => dates.indexOf(date))
    .filter((index) => index >= 0)
  return Math.min(...days)
}

function moveOf(change: PlanChange): number {
  if (change.kind !== 'moved') return 0
  const { now, was } = change
  return now.at === undefined || was.at === undefined
    ? WHOLE_DAY_MS
    : Math.abs(now.at - was.at)
}

function isSeenStop(value: unknown): value is SeenStop {
  const stop = (value ?? {}) as Partial<SeenStop>
  return (
    typeof stop.id === 'string' &&
    typeof stop.name === 'string' &&
    typeof stop.date === 'string' &&
    typeof stop.isSkipped === 'boolean'
  )
}

/** Holds a plan that did not fit into the storage, until the page closes. */
const unsaved = new Map<string, readonly SeenStop[]>()

/** The plan that the person last saw. Missing at the first look. */
export function readSeenPlan(tripId: string): readonly SeenStop[] | undefined {
  const kept = unsaved.get(tripId)
  if (kept) return kept
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem(SEEN_PLAN_PREFIX + tripId) ?? 'null',
    )
    return Array.isArray(saved) ? saved.filter(isSeenStop) : undefined
  } catch {
    return undefined
  }
}

export function saveSeenPlan(tripId: string, plan: readonly SeenStop[]): void {
  try {
    localStorage.setItem(SEEN_PLAN_PREFIX + tripId, JSON.stringify(plan))
    unsaved.delete(tripId)
  } catch {
    unsaved.set(tripId, plan)
  }
}

/** The phone can have free space again, so a plan in the memory gets another try. */
export function retrySeenPlan(tripId: string): void {
  const plan = unsaved.get(tripId)
  if (plan) saveSeenPlan(tripId, plan)
}

export function forgetSeenPlan(tripId: string): void {
  unsaved.delete(tripId)
  try {
    localStorage.removeItem(SEEN_PLAN_PREFIX + tripId)
  } catch {
    // Without access to the storage there is nothing to forget.
  }
}
