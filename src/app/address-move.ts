import { isFollowedTripId } from '@/domains/sharing/models/followed-trip'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

const SINCE = 'tabiki.moveSince'
const NOTHING_TO_MOVE = 'tabiki.nothingToMove'

/**
 * The time of the first notice about the move. A backup from before that time can lack
 * the links of the planner, because an older version of Tabiki did not save them.
 */
export function moveSince(): number {
  try {
    const saved = Number(localStorage.getItem(SINCE))
    if (saved > 0) return saved
    const now = Date.now()
    localStorage.setItem(SINCE, String(now))
    return now
  } catch {
    // Without local storage, the app does not know its last backup either.
    return Date.now()
  }
}

export function hasNothingToMove(): boolean {
  try {
    return localStorage.getItem(NOTHING_TO_MOVE) !== null
  } catch {
    return false
  }
}

export function saveNothingToMove(): void {
  try {
    localStorage.setItem(NOTHING_TO_MOVE, 'yes')
  } catch {
    // The offer comes back at the next start.
  }
}

export interface OwnTrips {
  readonly count: number
  /** The trips that the last backup does not hold as they are now. */
  readonly changed: readonly string[]
}

/**
 * Reads the trips of this person. A trip of another planner comes back with its link,
 * so it does not move.
 *
 * @param backedUpAt The time of the last backup, or null without one.
 */
export async function readOwnTrips(
  db: ISqliteAdapter,
  backedUpAt: number | null,
): Promise<OwnTrips> {
  const rows = await db.execute('SELECT id, name, updated_at FROM trips')
  const own = rows.filter(({ id }) => !isFollowedTripId(String(id)))
  if (backedUpAt === null) return { count: own.length, changed: [] }

  // A publish does not change the trip, but the backup must know the last version.
  const isLater = (at: unknown) => Date.parse(String(at)) >= backedUpAt
  const published = new Set(
    (await new ShareRepository(db).findAll())
      .filter(({ sent }) => sent.some(({ at }) => isLater(at)))
      .map(({ tripId }) => tripId),
  )
  return {
    count: own.length,
    changed: own
      .filter(
        ({ id, updated_at }) =>
          isLater(updated_at) || published.has(String(id)),
      )
      .map(({ name }) => String(name)),
  }
}
