import type { SqliteAdapterRow, SqliteReader } from '@/shared/db/SqliteAdapter'
import type { BookingType } from '@/domains/booking/models/booking-types'
import { bookingFromRow } from '@/domains/booking/mappers/row-fns'
import { startOf, whenWords } from '@/domains/booking/services/ticket-words'

export interface BookingChoice {
  readonly id: string
  readonly name: string
  readonly type: BookingType
  /** The same words as in the list of bookings, for example "Sun 9 May, 23:50". */
  readonly when: string
}

export interface TripChoice {
  readonly id: string
  readonly name: string
  readonly isOver: boolean
  readonly bookings: readonly BookingChoice[]
}

interface Row extends SqliteAdapterRow {
  readonly trip_id: string
  readonly trip_name: string
  readonly trip_end: string
}

/** The first one comes first, and a booking without a day comes last. */
function byStart(one: string, other: string): number {
  if (!one || !other) return Number(!one) - Number(!other)
  return Number(one > other) - Number(one < other)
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
    `SELECT bookings.*, trips.name AS trip_name, trips.end_date AS trip_end
     FROM bookings JOIN trips ON trips.id = bookings.trip_id
     WHERE bookings.status <> 'cancelled'
       AND trips.id NOT IN (SELECT id FROM followed_trips)
     ORDER BY
       trips.end_date < ?,
       CASE WHEN trips.end_date >= ? THEN trips.start_date END,
       trips.end_date DESC, trips.id, bookings.name`,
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
      bookings: own
        .map(bookingFromRow)
        // The list is new here, and an older web view has no toSorted.
        .sort((one, other) => byStart(startOf(one), startOf(other)))
        .map((booking) => ({
          id: booking.id,
          name: booking.name,
          type: booking.type,
          when: whenWords(booking),
        })),
    }
  })
}
