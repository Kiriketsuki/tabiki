import { isFollowedTripId } from '@/domains/sharing/models/followed-trip'
import { isUntouchedExample } from '@/domains/trip/example-trip'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import type { SavedTrip } from '@/domains/trip-data/adapters/backup-file'
import { linkStateOf } from '@/domains/trip-data/adapters/backup-links'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'

const NOTHING_TO_MOVE = 'tabiki.nothingToMove'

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
  /** The trips that the backup does not hold as they are now, with all files. */
  readonly changed: readonly string[]
  /** The trips in the backup that this device no longer has. */
  readonly deleted: readonly string[]
}

/**
 * Compares the trips of this person with the last backup. A trip of another planner
 * comes back with its link, so it does not move.
 *
 * Any other date counts, also an earlier one, because a restore brings back an old date.
 */
export async function compareWithBackup(
  db: ISqliteAdapter,
  backup: readonly SavedTrip[],
): Promise<OwnTrips> {
  const shares = await new ShareRepository(db).findAll()
  const rows = await db.execute(
    'SELECT id, name, created_at, updated_at FROM trips',
  )
  const own = rows
    .map((row) => ({
      id: String(row.id),
      name: String(row.name),
      date: String(row.updated_at),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    }))
    .filter((trip) => !isFollowedTripId(trip.id) && !isUntouchedExample(trip))
  const saved = new Map(backup.map((trip) => [trip.id, trip]))
  const here = new Set(own.map(({ id }) => id))
  return {
    count: own.length,
    changed: own
      .filter(({ id, date }) => {
        const copy = saved.get(id)
        return copy?.date !== date || copy.link !== linkStateOf(shares, id)
      })
      .map(({ name }) => name),
    deleted: backup.filter(({ id }) => !here.has(id)).map(({ name }) => name),
  }
}
