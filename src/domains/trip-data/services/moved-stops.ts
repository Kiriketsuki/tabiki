import type { Day, Item } from '@/lib/trkip-format'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { mapItem } from '@/domains/trip-data/mappers/item-mapper'
import type {
  DayChoice,
  DayConflict,
  MergePlan,
} from '@/domains/trip-data/types/import-types'
import { contentKey, openStops, type MovedIds } from './compare-stops'
import { daysWithItems } from './merge-service'

/** One stop that stands on another day in the file. */
export interface MovedStop {
  readonly yours: PersistedItem
  readonly incoming: Item
  /** The date in the trip of the person. */
  readonly from: string
  /** The date in the file. */
  readonly to: string
}

type Choices = ReadonlyMap<string, DayChoice>

/** True takes the day of the file. The key is the ID of the own stop. */
export type MoveDecisions = ReadonlyMap<string, boolean>

export interface SettledPlan {
  readonly plan: MergePlan
  readonly choices: Choices
  /** Dates that can end without a stop, because their stop moved away. */
  readonly emptied: ReadonlySet<string>
}

/** A file can use an ID such as "lunch" again, so the ID alone proves nothing. */
const isSameStop = (yours: PersistedItem, incoming: Item): boolean =>
  yours.id === incoming.id && yours.name.trim() === incoming.name.trim()

/**
 * Finds the stops that moved. The ID and the name decide first. The file can also
 * give each stop a new ID. Then a stop moved when its content is gone from a day
 * of the file and stands on another one.
 *
 * A part of a trip can leave out the old day. Nothing then shows that the stop left
 * it, so only a stop with the same content counts. A second copy of a stop is easy
 * to delete, and a lost stop is not.
 */
export function findMovedStops({
  incoming,
  existing,
}: MergePlan): readonly MovedStop[] {
  const own = daysWithItems(existing)
  const ownByDate = new Map(own.map(({ day, items }) => [day.date, items]))
  const fileByDate = new Map(incoming.days.map((day) => [day.date, day.items]))
  const dates = [...new Set([...ownByDate.keys(), ...fileByDate.keys()])].sort()
  const openOn = (moved: MovedIds, byName: boolean) =>
    dates.map((date) => ({
      date,
      ...openStops(
        ownByDate.get(date) ?? [],
        fileByDate.get(date) ?? [],
        moved,
        byName,
      ),
    }))

  const first = openOn(idsOf([]), false)
  const sameId = first.flatMap(({ date: from, yours }) =>
    yours.flatMap((stop): MovedStop[] => {
      const isMoved = (item: Item): boolean =>
        isSameStop(stop, item) &&
        (fileByDate.has(from) || contentKey(stop) === contentKey(item))
      const day = first.find(({ incoming: items }) => items.some(isMoved))
      const item = day?.incoming.find(isMoved)
      return day && item
        ? [{ yours: stop, incoming: item, from, to: day.date }]
        : []
    }),
  )

  const ownIds = new Set(existing.items.map(({ id }) => id))
  const fileIds = new Set(
    incoming.days.flatMap((day) => day.items.map(({ id }) => id)),
  )
  const rest = openOn(idsOf(sameId), true)
  const free = rest.flatMap(({ date: to, incoming: items }) =>
    items.filter(({ id }) => !ownIds.has(id)).map((item) => ({ item, to })),
  )
  const sameContent = rest
    .filter(({ date }) => fileByDate.has(date))
    .flatMap(({ date: from, yours }) =>
      yours
        .filter(({ id }) => !fileIds.has(id))
        .flatMap((stop): MovedStop[] => {
          const key = contentKey(stop)
          const index = free.findIndex(({ item }) => contentKey(item) === key)
          if (index < 0) return []
          const [{ item, to }] = free.splice(index, 1)
          return [{ yours: stop, incoming: item, from, to }]
        }),
    )
  return [...sameId, ...sameContent]
}

/** The IDs that the comparison of one day leaves out. */
export const idsOf = (moves: readonly MovedStop[]): MovedIds => ({
  yours: new Set(moves.map(({ yours }) => yours.id)),
  incoming: new Set(moves.map(({ incoming }) => incoming.id)),
})

/**
 * The person decides one time. Without a decision, a stop moves when the person
 * takes one of its two days from the file. Otherwise it stays.
 */
export const isMoveTaken = (
  { yours, from, to }: MovedStop,
  choices: Choices,
  decisions: MoveDecisions,
): boolean =>
  decisions.get(yours.id) ??
  [from, to].some((date) => choices.get(date) === 'take-incoming')

/**
 * Writes each decision into the plan, so that no day can lose the stop or get it
 * a second time. After a stay, the file has the stop on the day of the person.
 * After a move, the trip has it on the day of the file. It is then an equal stop
 * on this day, and an equal stop stays in each choice.
 */
export function settleMovedStops(
  plan: MergePlan,
  choices: Choices,
  decisions: MoveDecisions,
): SettledPlan {
  return findMovedStops(plan).reduce<SettledPlan>(
    (settled, move) =>
      isMoveTaken(move, choices, decisions)
        ? takeMove(settled, move)
        : refuseMove(settled, move),
    { plan, choices, emptied: new Set() },
  )
}

function refuseMove(settled: SettledPlan, move: MovedStop): SettledPlan {
  const { yours, incoming, from, to } = move
  const named = renameInBookings(settled.plan, incoming.id, yours.id)
  const without = changeFileDay(named, to, (items) =>
    items.filter(({ id }) => id !== incoming.id),
  )
  return {
    ...settled,
    plan: changeFileDay(without, from, (items) => insertByTime(items, yours)),
  }
}

function takeMove(settled: SettledPlan, move: MovedStop): SettledPlan {
  const { yours, incoming, from, to } = move
  const stop: Item = { ...incoming, id: yours.id }
  const named = renameInBookings(settled.plan, incoming.id, yours.id)
  const onNewDay = changeFileDay(named, to, (items) =>
    items.map((item) => (item.id === incoming.id ? stop : item)),
  )
  const plan = changeConflict(withConflict(onNewDay, from), (conflict) => {
    const { date, existingDay, existingItems } = conflict
    if (date === from) {
      return existingItems.filter(({ id }) => id !== yours.id)
    }
    return date === to
      ? [
          ...existingItems,
          mapItem(stop, existingDay.id, placeByTime(existingItems, stop)),
        ]
      : existingItems
  })
  return {
    plan,
    choices: new Map([
      ...settled.choices,
      ...[from, to].flatMap((date): [string, DayChoice][] => {
        const conflict = plan.conflictingDays.find((day) => day.date === date)
        return conflict
          ? [[date, withStop(conflict, settled.choices.get(date), yours.id)]]
          : []
      }),
    ]),
    emptied: new Set([...settled.emptied, from]),
  }
}

/** A day that a stop leaves or joins changes, also when the person keeps it. */
function withStop(
  { existingItems }: DayConflict,
  choice: DayChoice = 'keep-existing',
  movedId: string,
): DayChoice {
  if (choice === 'take-incoming') return choice
  const isListed = (id: string): boolean =>
    typeof choice !== 'object' || id === movedId || choice.yours.includes(id)
  return {
    yours: existingItems.map(({ id }) => id).filter(isListed),
    incoming: typeof choice === 'object' ? choice.incoming : [],
  }
}

function changeConflict(
  plan: MergePlan,
  itemsOf: (conflict: DayConflict) => readonly PersistedItem[],
): MergePlan {
  return {
    ...plan,
    conflictingDays: plan.conflictingDays.map((conflict) => ({
      ...conflict,
      existingItems: itemsOf(conflict),
    })),
  }
}

/** The file can leave out the day where the stop was. It then changes too. */
function withConflict(plan: MergePlan, date: string): MergePlan {
  if (plan.conflictingDays.some((conflict) => conflict.date === date)) {
    return plan
  }
  const own = daysWithItems(plan.existing).find(({ day }) => day.date === date)
  if (!own) return plan
  const incomingDay: Day = {
    type: 'day',
    format_version: own.day.format_version,
    trip: plan.tripSlug,
    date,
    day_number: own.day.day_number,
    items: [],
    body: '',
  }
  return {
    ...plan,
    conflictingDays: [
      ...plan.conflictingDays,
      {
        date,
        existingDay: own.day,
        incomingDay,
        existingItems: own.items,
        incomingItems: [],
      },
    ],
  }
}

function changeFileDay(
  plan: MergePlan,
  date: string,
  change: (items: readonly Item[]) => readonly Item[],
): MergePlan {
  const changeDay = (day: Day): Day =>
    day.date === date ? { ...day, items: change(day.items) } : day
  return {
    ...plan,
    incoming: { ...plan.incoming, days: plan.incoming.days.map(changeDay) },
    newDays: plan.newDays.map(changeDay),
    conflictingDays: plan.conflictingDays.map((conflict) => {
      const incomingDay = changeDay(conflict.incomingDay)
      return { ...conflict, incomingDay, incomingItems: incomingDay.items }
    }),
  }
}

/** The bookings of the file follow the stop to the ID that it has in the trip. */
function renameInBookings(
  plan: MergePlan,
  fileId: string,
  ownId: string,
): MergePlan {
  if (fileId === ownId) return plan
  const { trip } = plan.incoming
  return {
    ...plan,
    incoming: {
      ...plan.incoming,
      trip: {
        ...trip,
        bookings: trip.bookings?.map((booking) => ({
          ...booking,
          item_ids: booking.item_ids?.map((id) => (id === fileId ? ownId : id)),
        })),
      },
    },
  }
}

/** Ways follow the order of the stops, so the place must fit the time. */
function placeByTime(items: readonly PersistedItem[], stop: Item): number {
  const start = stop.time_start
  const sorted = [...items].sort((a, b) => a.sort_order - b.sort_order)
  const index = start
    ? sorted.findIndex((item) => (item.time_start ?? '~') > start)
    : -1
  if (index < 0) return Number.MAX_SAFE_INTEGER
  const next = sorted[index].sort_order
  const before = index > 0 ? sorted[index - 1].sort_order : next - 1
  return (before + next) / 2
}

function insertByTime(items: readonly Item[], stop: Item): readonly Item[] {
  const start = stop.time_start
  const index = start
    ? items.findIndex((item) => (item.time_start ?? '~') > start)
    : -1
  return index < 0
    ? [...items, stop]
    : [...items.slice(0, index), stop, ...items.slice(index)]
}
