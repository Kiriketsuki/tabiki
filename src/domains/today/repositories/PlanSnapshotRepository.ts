import { withoutNoPlace } from '@/shared/point'
import { rethrowSaveError } from '@/shared/db/storage-full'
import type {
  PersistedBooking,
  PersistedBookingItemLink,
} from '@/domains/booking/models/persisted'
import { bookingFromRow, bookingToRow } from '@/domains/booking/mappers/row-fns'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { itemFromRow } from '@/domains/trip/repositories/TripRepository'
import { buildInsert } from '@/domains/trip-data/builders/statement-builder'
import type { SqlStatement } from '@/domains/trip-data/builders/statement-builder'
import { itemToRow } from '@/domains/trip-data/mappers/row-fns'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
  SqliteReader,
} from '@/shared/db/SqliteAdapter'
import { areSameStops } from '../same-stop'

/** `undo` is the last quick change. `test` is the plan before a test day. */
export type SnapshotKind = 'undo' | 'test'

export interface PlanSnapshot {
  readonly tripId: string
  readonly kind: SnapshotKind
  readonly label: string
  /** The day of the trip on which the planner made the change. */
  readonly date: string
  readonly before: SavedStops
  /** The changed stops. Empty for a test. */
  readonly after: readonly PersistedItem[]
}

export interface SavedStops {
  readonly stops: readonly PersistedItem[]
  readonly links: readonly PersistedBookingItemLink[]
}

export interface PlanWrites {
  /** The stops that the caller read. The write fails if the trip has others now. */
  readonly expected?: {
    readonly tripId: string
    readonly stops: readonly PersistedItem[]
  }
  readonly update?: readonly PersistedItem[]
  readonly insert?: readonly PersistedItem[]
  readonly deleteIds?: readonly string[]
  /** The links of inserted stops. A link to a deleted booking stays away. */
  readonly links?: readonly PersistedBookingItemLink[]
  /** The stops whose routes need a new calculation. */
  readonly movedIds?: readonly string[]
  /** The bookings whose times need a change. */
  readonly bookings?: readonly PersistedBooking[]
  readonly saveSnapshot?: PlanSnapshot
  readonly dropSnapshots?: {
    readonly tripId: string
    readonly kinds: readonly SnapshotKind[]
  }
}

/** Another tab changed the stops, so nothing changed here. */
export class PlanChangedError extends Error {
  constructor(tripId: string) {
    super(`The stops of trip ${tripId} changed. Read them again.`)
    this.name = 'PlanChangedError'
  }
}

export class PlanSnapshotRepository {
  constructor(private readonly db: ISqliteAdapter) {}

  async find(tripId: string, kind: SnapshotKind): Promise<PlanSnapshot | null> {
    const rows = await this.db.execute(
      'SELECT * FROM plan_snapshots WHERE trip_id = ? AND kind = ?',
      [tripId, kind],
    )
    const row = rows.at(0)
    return row ? snapshotFromRow(row) : null
  }

  async tripsWith(kind: SnapshotKind): Promise<readonly string[]> {
    const rows = await this.db.execute(
      'SELECT trip_id FROM plan_snapshots WHERE kind = ? ORDER BY trip_id',
      [kind],
    )
    return rows.map((row) => row['trip_id'] as string)
  }

  /** Tells if the trip holds the pretended plan of a test day. */
  async holdsTestPlan(tripId: string): Promise<boolean> {
    const real = await this.find(tripId, 'test')
    if (!real) return false
    return !areSameStops(real.before.stops, await this.stopsOfTrip(tripId))
  }

  async stopsOfTrip(tripId: string): Promise<readonly PersistedItem[]> {
    return readStops(this.db, tripId)
  }

  async linksOfTrip(
    tripId: string,
  ): Promise<readonly PersistedBookingItemLink[]> {
    const rows = await this.db.execute(
      `SELECT links.booking_id, links.item_id FROM booking_item_links AS links
       JOIN bookings ON bookings.id = links.booking_id
       WHERE bookings.trip_id = ?`,
      [tripId],
    )
    return rows.map((row) => ({
      booking_id: row['booking_id'] as string,
      item_id: row['item_id'] as string,
    }))
  }

  /** The date of each day of the trip, by the ID of the day. */
  async datesOfTrip(tripId: string): Promise<ReadonlyMap<string, string>> {
    const rows = await this.db.execute(
      'SELECT id, date FROM days WHERE trip_id = ?',
      [tripId],
    )
    return new Map(
      rows.map((row) => [row['id'] as string, row['date'] as string]),
    )
  }

  async bookingsOfTrip(tripId: string): Promise<readonly PersistedBooking[]> {
    const rows = await this.db.execute(
      'SELECT * FROM bookings WHERE trip_id = ?',
      [tripId],
    )
    return rows.map(bookingFromRow)
  }

  /** Runs all writes in one transaction. A failure leaves the trip as it was. */
  async write({
    expected,
    update = [],
    insert = [],
    deleteIds = [],
    links = [],
    movedIds = [],
    bookings = [],
    saveSnapshot,
    dropSnapshots,
  }: PlanWrites): Promise<void> {
    const statements = [
      ...deleteIds.map((id) => ({
        sql: 'DELETE FROM items WHERE id = ?',
        params: [id],
      })),
      ...update.map(updateStop),
      ...insert.map((stop) => buildInsert('items', itemToRow(stop))),
      ...links.map((link) => ({
        sql: `INSERT OR IGNORE INTO booking_item_links (booking_id, item_id)
              SELECT id, ? FROM bookings WHERE id = ?`,
        params: [link.item_id, link.booking_id],
      })),
      ...movedIds.map((id) => ({
        sql: 'UPDATE routes SET stale = 1 WHERE from_item_id = ? OR to_item_id = ?',
        params: [id, id],
      })),
      ...bookings.map(updateBookingTimes),
      ...(dropSnapshots?.kinds ?? []).map((kind) => ({
        sql: 'DELETE FROM plan_snapshots WHERE trip_id = ? AND kind = ?',
        params: [dropSnapshots?.tripId, kind],
      })),
      ...(saveSnapshot ? [replaceSnapshot(saveSnapshot)] : []),
    ]
    await this.db
      .executeBatch(statements, async (db) => {
        if (!expected) return
        const now = await readStops(db, expected.tripId)
        if (!areSameStops(now, expected.stops)) {
          throw new PlanChangedError(expected.tripId)
        }
      })
      .catch(rethrowSaveError)
  }
}

async function readStops(
  db: SqliteReader,
  tripId: string,
): Promise<readonly PersistedItem[]> {
  const rows = await db.execute(
    `SELECT items.* FROM items JOIN days ON days.id = items.day_id
     WHERE days.trip_id = ? ORDER BY days.day_number, items.sort_order, items.id`,
    [tripId],
  )
  return rows.map(itemFromRow)
}

/** Changes the start and the details of a booking, and nothing else. */
function updateBookingTimes(booking: PersistedBooking): SqlStatement {
  const row = bookingToRow(booking)
  return {
    sql: `UPDATE bookings SET date_start = ?, extra_fields = ?, updated_at = ?
          WHERE id = ?`,
    params: [
      row['date_start'],
      row['extra_fields'],
      new Date().toISOString(),
      booking.id,
    ],
  }
}

/** The columns come from itemToRow, which returns fixed names only. */
function updateStop(stop: PersistedItem): SqlStatement {
  const { id, ...row } = itemToRow(stop)
  const columns = Object.keys(row)
  return {
    sql: `UPDATE items SET ${columns.map((name) => `${name} = ?`).join(', ')} WHERE id = ?`,
    params: [...Object.values(row), id],
  }
}

function replaceSnapshot(snapshot: PlanSnapshot): SqlStatement {
  return {
    sql: `INSERT OR REPLACE INTO plan_snapshots
          (trip_id, kind, label, trip_date, stops_before, stops_after)
          VALUES (?, ?, ?, ?, ?, ?)`,
    params: [
      snapshot.tripId,
      snapshot.kind,
      snapshot.label,
      snapshot.date,
      JSON.stringify(snapshot.before),
      JSON.stringify(snapshot.after),
    ],
  }
}

/** A plan that an older version saved can hold 0, 0. */
const readStop = (stop: PersistedItem): PersistedItem =>
  stop.location ? { ...stop, location: withoutNoPlace(stop.location) } : stop

function snapshotFromRow(row: SqliteAdapterRow): PlanSnapshot {
  const before = JSON.parse(row['stops_before'] as string) as SavedStops
  const after = JSON.parse(row['stops_after'] as string) as PersistedItem[]
  return {
    tripId: row['trip_id'] as string,
    kind: row['kind'] as SnapshotKind,
    label: row['label'] as string,
    date: row['trip_date'] as string,
    before: { ...before, stops: before.stops.map(readStop) },
    after: after.map(readStop),
  }
}
