import type { ISqliteAdapter, SqliteReader } from '@/shared/db/SqliteAdapter'
import type { AttachmentService } from '@/domains/booking/services/AttachmentService'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { digest } from '../adapters/backup-archive'
import {
  BackupRepository,
  type TripBackup,
} from '../repositories/BackupRepository'
import { hasSameContent } from './backup-comparison'
import { TestDayOpenError } from './test-day-open-error'

// A person reads the question before a restore for some time. Another window can
// change the trip meanwhile, and the restore must not drop that change.

type Files = Pick<AttachmentService, 'readAttachment'>

/** What the person saw, or what a trip holds now. */
export interface TripState {
  readonly trip: TripBackup
  /** The path of each attached file, with a hash of its content. */
  readonly files: ReadonlyMap<string, string>
}

/** Another window changed a trip, so the restore wrote nothing. */
export class TripChangedError extends Error {}

/** The device does not have the file. */
export const NO_FILE = 'no file'

/** Another error, so a file can be there. The restore must not use its path. */
const UNREADABLE = 'unreadable'

export async function hashOf(files: Files, path: string): Promise<string> {
  try {
    return await digest(await (await files.readAttachment(path)).arrayBuffer())
  } catch (error) {
    // The restore replaces a file that nobody can open, as the question says.
    const isAbsent =
      error instanceof DOMException && error.name === 'NotFoundError'
    return isAbsent ? NO_FILE : UNREADABLE
  }
}

export async function readState(
  trip: TripBackup,
  files: Files,
): Promise<TripState> {
  const hashes = new Map<string, string>()
  for (const file of trip.booking_attachments) {
    for (const path of [file.file_path, file.thumbnail_path]) {
      if (path) hashes.set(path, await hashOf(files, path))
    }
  }
  return { trip, files: hashes }
}

const pathsOf = ({ booking_attachments }: TripBackup): string =>
  booking_attachments
    .map(({ id, file_path, thumbnail_path }) =>
      JSON.stringify([id, file_path, thumbnail_path]),
    )
    .sort()
    .join()

/** The comparison leaves out the paths. A new path here holds a replaced file. */
const hasSamePaths = (seen: TripBackup, now: TripBackup): boolean =>
  pathsOf(seen) === pathsOf(now)

/**
 * Tells if a person changed the rows of a trip. Each edit of a person sets a new
 * date, see migration 11. A write of the app itself keeps the date, such as the
 * coordinates that a route lookup finds. An edit that a person took back leaves only
 * a new date. Neither of the two needs a second question.
 */
const isEdited = (seen: TripBackup, now: TripBackup): boolean =>
  seen.trip.updated_at !== now.trip.updated_at &&
  !(hasSameContent(seen, now) && hasSamePaths(seen, now))

export const isSameState = (seen: TripState, now: TripState): boolean =>
  !isEdited(seen.trip, now.trip) &&
  [...seen.files].every(([path, hash]) => now.files.get(path) === hash)

/**
 * A test day keeps the real plan outside the trip, and no backup holds it. A restore
 * deletes it, so the person must end the test day first.
 */
export async function requireNoTestDay(
  reader: SqliteReader,
  trips: Iterable<TripBackup>,
): Promise<void> {
  const plans = new PlanSnapshotRepository(reader as ISqliteAdapter)
  const open = new Set(await plans.tripsWith('test'))
  for (const { trip } of trips) {
    if (open.has(trip.id))
      throw new TestDayOpenError(
        `A test day of ${trip.name} is open, so Tabiki restored nothing. End the test day or choose which plan to keep. Then restore the backup again.`,
      )
  }
}

/**
 * Compares the rows again inside the transaction that replaces the trips. No other
 * window can write between this check and the end.
 *
 * @param seen The trips that the person agreed to replace.
 * @param added The trips of the backup that the device did not have.
 */
export const requireSameTrips =
  (seen: ReadonlyMap<string, TripState>, added: ReadonlySet<string>) =>
  async (reader: SqliteReader): Promise<void> => {
    const now = await new BackupRepository(reader as ISqliteAdapter).readTrips(
      new Set([...seen.keys(), ...added]),
    )
    const isSame =
      now.length === seen.size &&
      now.every((trip) => {
        const before = seen.get(trip.trip.id)
        return before !== undefined && !isEdited(before.trip, trip)
      })
    if (!isSame)
      throw new TripChangedError('A trip changed during the restore.')
    await requireNoTestDay(
      reader,
      [...seen.values()].map(({ trip }) => trip),
    )
  }
