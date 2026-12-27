import { generateItemId, type Day, type Item } from '@/lib/trkip-format'
import type {
  DayChoice,
  DayConflict,
  DayResolution,
  MergePlan,
} from '@/domains/trip-data/types/import-types'
import { daysWithItems } from './merge-service'

/**
 * Turns the choices of the merge page into a plan that applyMergePlan can run.
 *
 * A stop of the person and a stop of the file can have the same ID. The merge
 * service knows stops by their ID only. So the plan that leaves this function
 * holds only the stops that the person chose, and each of them has its own ID.
 *
 * An own stop keeps its ID, because its bookings and routes point to it. A stop
 * of the file gets a new ID when a kept own stop has the same one.
 */
export function applyChoices(
  plan: MergePlan,
  choices: ReadonlyMap<string, DayChoice>,
): { plan: MergePlan; resolutions: Map<string, DayResolution> } {
  const ownIds = keptOwnIds(plan, choices)
  const giveFreeId = (item: Item): Item =>
    ownIds.has(item.id) ? { ...item, id: generateItemId(item.name) } : item
  // The trip takes nothing from an unchanged day or a day that the person kept.
  const keptDates = new Set([
    ...plan.unchangedDays,
    ...plan.conflictingDays
      .map((conflict) => conflict.date)
      .filter((date) => choiceOf(choices, date) === 'keep-existing'),
  ])
  const takeDay = (day: Day): Day =>
    keptDates.has(day.date)
      ? day
      : {
          ...day,
          items: takenItems(day, choiceOf(choices, day.date)).map(giveFreeId),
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
      existingItems: keptItems(conflict, choiceOf(choices, conflict.date)),
    }
  })

  return {
    plan: {
      ...plan,
      incoming: { ...plan.incoming, days: [...days.values()] },
      newDays: plan.newDays.map((day) => days.get(day.date) ?? day),
      conflictingDays,
    },
    resolutions: new Map(
      conflictingDays.map((conflict) => [
        conflict.date,
        toResolution(conflict, choiceOf(choices, conflict.date)),
      ]),
    ),
  }
}

/** A day without a choice stays as it is. */
const choiceOf = (
  choices: ReadonlyMap<string, DayChoice>,
  date: string,
): DayChoice => choices.get(date) ?? 'keep-existing'

/** The IDs of all own stops that stay in the trip, on every day. */
function keptOwnIds(
  plan: MergePlan,
  choices: ReadonlyMap<string, DayChoice>,
): Set<string> {
  const conflicts = new Map(plan.conflictingDays.map((c) => [c.date, c]))
  return new Set(
    daysWithItems(plan.existing).flatMap(({ day, items }) => {
      const conflict = conflicts.get(day.date)
      const kept = conflict
        ? keptItems(conflict, choiceOf(choices, day.date))
        : items
      return kept.map((item) => item.id)
    }),
  )
}

function keptItems(
  { existingItems }: DayConflict,
  choice: DayChoice,
): DayConflict['existingItems'] {
  if (choice === 'take-incoming') return []
  if (typeof choice !== 'object') return existingItems
  return existingItems.filter((item) => choice.yours.includes(item.id))
}

function takenItems(day: Day, choice: DayChoice): readonly Item[] {
  if (typeof choice !== 'object') return day.items
  return day.items.filter((item) => choice.incoming.includes(item.id))
}

function toResolution(
  { existingItems, incomingItems }: DayConflict,
  choice: DayChoice,
): DayResolution {
  if (typeof choice !== 'object') return choice
  return {
    cherryPick: [...existingItems, ...incomingItems].map((item) => item.id),
  }
}
