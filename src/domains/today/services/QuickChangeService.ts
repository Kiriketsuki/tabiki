import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { PlanChangedError } from '../repositories/PlanSnapshotRepository'
import type { PlanSnapshotRepository } from '../repositories/PlanSnapshotRepository'
import { isSameStop } from '../same-stop'

/** Only the fields that change. `moveStops` returns the times in this form. */
export interface StopPatch {
  readonly id: string
  readonly time_start?: string
  readonly time_end?: string
  readonly duration?: number
  /** False puts the stop back. */
  readonly skipped?: boolean
  readonly fixed?: boolean
  readonly location?: PersistedItem['location']
}

export interface QuickChange {
  readonly tripId: string
  /** The day of today in the trip. Undo ends with this day. */
  readonly date: string
  /** What the line "Last change" shows, such as "Tram 30 min later". */
  readonly label: string
  readonly changed: readonly StopPatch[]
  readonly added?: readonly PersistedItem[]
}

/**
 * - `undone`: the stops are as they were before the change
 * - `changed`: someone edited one of the stops later, so nothing changed
 * - `none`: there is no change to take back
 */
export type UndoResult = 'undone' | 'changed' | 'none'

/** Stores the quick changes of the Today screen. Section 4 of the F6.2 design. */
export class QuickChangeService {
  constructor(private readonly plans: PlanSnapshotRepository) {}

  /** Stores the change and its undo record in one transaction. */
  async save(change: QuickChange): Promise<void> {
    const { tripId, date, label, changed, added = [] } = change
    if (changed.length + added.length === 0) {
      throw new RangeError('A quick change needs at least one stop.')
    }
    const current = await this.plans.stopsOfTrip(tripId)
    const stops = byId(current)
    const pairs = changed.map((patch) => {
      const before = stops.get(patch.id)
      if (!before) {
        throw new RangeError(`Stop ${patch.id} is not in trip ${tripId}.`)
      }
      return { before, after: applyPatch(before, patch) }
    })
    const update = pairs.map(({ after }) => after)

    await this.plans.write({
      expected: { tripId, stops: current },
      update,
      insert: added,
      saveSnapshot: {
        tripId,
        kind: 'undo',
        label,
        date,
        before: { stops: pairs.map(({ before }) => before), links: [] },
        after: [...update, ...added],
      },
    })
  }

  /** The label of the change that undo takes back on this day. */
  async lastChange(tripId: string, date: string): Promise<string | undefined> {
    const snapshot = await this.plans.find(tripId, 'undo')
    return snapshot?.date === date ? snapshot.label : undefined
  }

  async undo(tripId: string, date: string): Promise<UndoResult> {
    const snapshot = await this.plans.find(tripId, 'undo')
    if (snapshot?.date !== date) return 'none'

    const current = await this.plans.stopsOfTrip(tripId)
    const now = byId(current)
    const { before, after } = snapshot
    if (!after.every((stop) => isSameStop(now.get(stop.id), stop))) {
      return 'changed'
    }
    const oldIds = byId(before.stops)
    try {
      await this.plans.write({
        expected: { tripId, stops: current },
        update: before.stops,
        deleteIds: after.map(({ id }) => id).filter((id) => !oldIds.has(id)),
        dropSnapshots: { tripId, kinds: ['undo'] },
      })
      return 'undone'
    } catch (error) {
      if (error instanceof PlanChangedError) return 'changed'
      throw error
    }
  }
}

/** The file holds `skipped` only when it is true. */
function applyPatch(stop: PersistedItem, patch: StopPatch): PersistedItem {
  const { skipped, ...fields } = { ...stop, ...patch }
  return skipped === true ? { ...fields, skipped } : fields
}

function byId(
  stops: readonly PersistedItem[],
): ReadonlyMap<string, PersistedItem> {
  return new Map(stops.map((stop) => [stop.id, stop]))
}
