import {
  generateItemId,
  type Booking,
  type Day,
  type Item,
} from '@/lib/trkip-format'
import type {
  DayChoice,
  DayConflict,
  DayResolution,
  MergePlan,
} from '@/domains/trip-data/types/import-types'
import { equalIds } from './compare-stops'
import { daysWithItems } from './merge-service'
import { settleMovedStops, type MoveDecisions } from './moved-stops'

/**
 * Turns the choices of the merge page into a plan that applyMergePlan can run.
 *
 * A stop of the person and a stop of the file can have the same ID. The merge
 * service knows stops by their ID only. So the plan that leaves this function
 * holds only the stops that the person chose, and each of them has its own ID.
 *
 * An own stop keeps its ID, because its bookings and routes point to it. A stop
 * of the file gets a new ID when a kept own stop has the same one, and the
 * bookings of the file follow it.
 *
 * An equal stop is one stop. It keeps the ID of the own stop in each choice, and
 * the stop of the file never goes beside it.
 *
 * A stop that moved to another day has one decision, so it ends on one day.
 */
export function applyChoices(
  source: MergePlan,
  dayChoices: ReadonlyMap<string, DayChoice>,
  decisions: MoveDecisions = new Map(),
): { plan: MergePlan; resolutions: Map<string, DayResolution> } {
  const { plan, choices, emptied } = settleMovedStops(
    source,
    dayChoices,
    decisions,
  )
  const equal = findEqualStops(plan)
  const fileStops = placeFileStops(plan, choices, equal)
  const isKeptDate = (date: string): boolean =>
    plan.conflictingDays.some((conflict) => conflict.date === date) &&
    choiceOf(choices, date) === 'keep-existing'
  const takeDay = (day: Day): Day => {
    if (isKeptDate(day.date)) return day
    // A list of stops already holds the own stop of each equal pair.
    const own =
      typeof choiceOf(choices, day.date) === 'object'
        ? equal.get(day.date)
        : undefined
    return {
      ...day,
      items: day.items.flatMap((item): Item[] => {
        const id = fileStops.get(item.id)
        return id && !own?.has(item.id) ? [{ ...item, id }] : []
      }),
    }
  }

  const days = new Map(
    plan.incoming.days.map((day) => [day.date, takeDay(day)]),
  )
  const conflictingDays = plan.conflictingDays.map((conflict): DayConflict => {
    const incomingDay = days.get(conflict.date) ?? conflict.incomingDay
    return {
      ...conflict,
      incomingDay,
      incomingItems: incomingDay.items,
      existingItems: keptItems(
        conflict,
        choiceOf(choices, conflict.date),
        equal.get(conflict.date),
      ),
    }
  })

  return {
    plan: {
      ...plan,
      incoming: {
        ...plan.incoming,
        trip: {
          ...plan.incoming.trip,
          bookings: moveLinks(plan, fileStops),
        },
        days: [...days.values()],
      },
      newDays: plan.newDays.map((day) => days.get(day.date) ?? day),
      conflictingDays,
    },
    resolutions: new Map(
      conflictingDays.map((conflict) => [
        conflict.date,
        toResolution(
          conflict,
          choiceOf(choices, conflict.date),
          emptied.has(conflict.date),
        ),
      ]),
    ),
  }
}

/** A day without a choice stays as it is. */
const choiceOf = (
  choices: ReadonlyMap<string, DayChoice>,
  date: string,
): DayChoice => choices.get(date) ?? 'keep-existing'

/** For each date, the own ID of each stop of the file that is equal. */
type EqualStops = ReadonlyMap<string, ReadonlyMap<string, string>>

function findEqualStops(plan: MergePlan): EqualStops {
  const own = new Map(
    daysWithItems(plan.existing).map(({ day, items }) => [day.date, items]),
  )
  const conflicts = new Map(
    plan.conflictingDays.map((conflict) => [
      conflict.date,
      conflict.existingItems,
    ]),
  )
  return new Map(
    plan.incoming.days.map((day) => [
      day.date,
      equalIds(conflicts.get(day.date) ?? own.get(day.date) ?? [], day.items),
    ]),
  )
}

/**
 * Gives the ID that each stop of the file has after the merge. A stop that the
 * person did not take has none.
 */
function placeFileStops(
  plan: MergePlan,
  choices: ReadonlyMap<string, DayChoice>,
  equal: EqualStops,
): Map<string, string | null> {
  const ownIds = keptOwnIds(plan, choices, equal)
  const unchanged = new Set(plan.unchangedDays)
  const newDates = new Set(plan.newDays.map((day) => day.date))

  const place = (day: Day, item: Item): string | null => {
    const ownId = equal.get(day.date)?.get(item.id)
    if (unchanged.has(day.date)) return ownId ?? item.id
    const choice = newDates.has(day.date)
      ? 'take-incoming'
      : choiceOf(choices, day.date)
    if (choice === 'keep-existing') return null
    if (ownId) return ownIds.has(ownId) ? ownId : null
    if (typeof choice === 'object' && !choice.incoming.includes(item.id)) {
      return null
    }
    return ownIds.has(item.id) ? generateItemId(item.name) : item.id
  }
  return new Map(
    plan.incoming.days.flatMap((day) =>
      day.items.map((item): [string, string | null] => [
        item.id,
        place(day, item),
      ]),
    ),
  )
}

/**
 * A link in the file means the stop of the file, so it follows that stop to its
 * new ID. It goes away when the person did not take the stop. A link that the
 * trip has already means the own stop, and it stays there.
 *
 * An empty list in the file removes the saved links. A list that is empty only
 * because the person took none of its stops says nothing, so the links stay.
 */
function moveLinks(
  { incoming, existing }: MergePlan,
  fileStops: ReadonlyMap<string, string | null>,
): readonly Booking[] | undefined {
  const isOwnLink = (bookingId: string, itemId: string): boolean =>
    (existing.booking_links ?? []).some(
      (link) => link.booking_id === bookingId && link.item_id === itemId,
    )

  return incoming.trip.bookings?.map((booking) => {
    if (!booking.item_ids?.length) return booking
    const itemIds = booking.item_ids.flatMap((itemId) => {
      if (isOwnLink(booking.id, itemId)) return [itemId]
      // The file can name a stop of a day that it does not hold.
      const id = fileStops.has(itemId) ? fileStops.get(itemId) : itemId
      return id ? [id] : []
    })
    return { ...booking, item_ids: itemIds.length ? itemIds : undefined }
  })
}

/** The IDs of all own stops that stay in the trip, on every day. */
function keptOwnIds(
  plan: MergePlan,
  choices: ReadonlyMap<string, DayChoice>,
  equal: EqualStops,
): Set<string> {
  const conflicts = new Map(plan.conflictingDays.map((c) => [c.date, c]))
  return new Set(
    daysWithItems(plan.existing).flatMap(({ day, items }) => {
      const conflict = conflicts.get(day.date)
      if (!conflict) return items.map((item) => item.id)
      const choice = choiceOf(choices, day.date)
      const pairs = equal.get(day.date)
      return choice === 'take-incoming'
        ? [...(pairs?.values() ?? [])]
        : keptItems(conflict, choice, pairs).map((item) => item.id)
    }),
  )
}

function keptItems(
  { existingItems }: DayConflict,
  choice: DayChoice,
  equal: ReadonlyMap<string, string> = new Map(),
): DayConflict['existingItems'] {
  if (choice === 'take-incoming') return []
  if (typeof choice !== 'object') return existingItems
  // A choice of the equal stop of the file means the own stop too.
  const kept = new Set([
    ...choice.yours,
    ...choice.incoming.flatMap((id) => equal.get(id) ?? []),
  ])
  return existingItems.filter((item) => kept.has(item.id))
}

function toResolution(
  { existingItems, incomingItems }: DayConflict,
  choice: DayChoice,
  mayBeEmpty: boolean,
): DayResolution {
  if (typeof choice !== 'object') return choice
  return {
    cherryPick: [...existingItems, ...incomingItems].map((item) => item.id),
    mayBeEmpty,
  }
}
