import type { SqliteReader } from '@/shared/db/SqliteAdapter'
import type { BookingType } from '@/domains/booking/models/booking-types'

export interface BookingChoice {
  readonly id: string
  readonly name: string
  readonly type: BookingType
  readonly dateStart: string | null
}

export interface TripChoice {
  readonly id: string
  readonly name: string
  readonly isOver: boolean
  readonly bookings: readonly BookingChoice[]
}

interface Row {
  readonly id: string
  readonly name: string
  readonly type: BookingType
  readonly date_start: string | null
  readonly trip_id: string
  readonly trip_name: string
  readonly trip_end: string
}

/**
 * The bookings that can take a file from another app. The next trip comes first, and
 * the last trip follows after all open ones. A trip that this phone only follows
 * belongs to somebody else, so it takes no file.
 */
export async function bookingsForFile(
  db: SqliteReader,
  today: string,
): Promise<TripChoice[]> {
  const rows = (await db.execute(
    `SELECT bookings.id, bookings.name, bookings.type, bookings.date_start,
       trips.id AS trip_id, trips.name AS trip_name, trips.end_date AS trip_end
     FROM bookings JOIN trips ON trips.id = bookings.trip_id
     WHERE bookings.status <> 'cancelled'
       AND trips.id NOT IN (SELECT id FROM followed_trips)
     ORDER BY
       trips.end_date < ?,
       CASE WHEN trips.end_date >= ? THEN trips.start_date END,
       trips.end_date DESC, trips.id,
       bookings.date_start IS NULL, bookings.date_start, bookings.name`,
    [today, today],
  )) as unknown as readonly Row[]
  const ids = [...new Set(rows.map(({ trip_id }) => trip_id))]
  return ids.map((id) => {
    const own = rows.filter(({ trip_id }) => trip_id === id)
    const [first] = own
    return {
      id,
      name: first.trip_name,
      isOver: first.trip_end < today,
      bookings: own.map((row) => ({
        id: row.id,
        name: row.name,
        type: row.type,
        dateStart: row.date_start,
      })),
    }
  })
}
