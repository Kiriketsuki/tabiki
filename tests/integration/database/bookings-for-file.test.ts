// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { bookingsForFile } from '@/domains/booking/services/bookings-for-file'
import { device } from '@test/helpers/backup-device'

const TODAY = '2027-05-10'

async function tripsOf(
  trips: ReadonlyArray<readonly [id: string, start: string, end: string]>,
) {
  const { db, sql } = await device()
  for (const [id, start, end] of trips) {
    sql
      .prepare(
        `INSERT INTO trips (id, format_version, name, start_date, end_date, home_currency, status, created_at, updated_at)
         VALUES (?, '1', ?, ?, ?, 'SGD', 'planning', '', '')`,
      )
      .run(id, `Trip ${id}`, start, end)
  }
  const book = (id: string, trip: string, date: string | null, status = '') =>
    sql
      .prepare(
        `INSERT INTO bookings (id, trip_id, type, status, name, date_start, created_at, updated_at)
         VALUES (?, ?, 'hotel', ?, ?, ?, '', '')`,
      )
      .run(id, trip, status || 'confirmed', id, date)
  return { db, sql, book }
}

describe('The bookings that can take a file', () => {
  it('shows the trip of now first, then the next ones, then the last one', async () => {
    const { db, book } = await tripsOf([
      ['old', '2025-01-01', '2025-01-05'],
      ['last', '2027-01-01', '2027-01-05'],
      ['next', '2027-08-01', '2027-08-05'],
      ['now', '2027-05-08', '2027-05-10'],
    ])
    for (const trip of ['old', 'last', 'next', 'now'])
      book(`of-${trip}`, trip, null)
    const trips = await bookingsForFile(db, TODAY)
    expect(trips.map(({ id }) => id)).toEqual(['now', 'next', 'last', 'old'])
    expect(trips.map(({ isOver }) => isOver)).toEqual([
      false,
      false,
      true,
      true,
    ])
  })

  it('sorts by day and leaves out what takes no file', async () => {
    const { db, sql, book } = await tripsOf([
      ['mine', '2027-06-01', '2027-06-05'],
      ['theirs', '2027-06-01', '2027-06-05'],
      ['empty', '2027-06-01', '2027-06-05'],
    ])
    book('no-day', 'mine', null)
    book('second', 'mine', '2027-06-03')
    book('first', 'mine', '2027-06-01T10:00')
    book('gone', 'mine', '2027-06-02', 'cancelled')
    book('foreign', 'theirs', '2027-06-02')
    sql.exec(
      `INSERT INTO followed_trips (id, link_secret, version, checked_at) VALUES ('theirs', 's', 1, '')`,
    )
    const [trip, ...others] = await bookingsForFile(db, TODAY)
    expect(others).toEqual([])
    expect(trip.bookings.map(({ id }) => id)).toEqual([
      'first',
      'second',
      'no-day',
    ])
  })

  it('shows a flight with the day and the time when it leaves', async () => {
    const { db, sql, book } = await tripsOf([
      ['mine', '2027-06-01', '2027-06-05'],
    ])
    const flight = (id: string, leaves: string) => {
      book(id, 'mine', '2027-06-02')
      const extra = JSON.stringify({ details: { departure_time: leaves } })
      sql
        .prepare(
          `UPDATE bookings SET type = 'flight', extra_fields = ? WHERE id = ?`,
        )
        .run(extra, id)
    }
    book('a-hotel', 'mine', '2027-06-02')
    flight('b-late', '2027-06-02T18:00')
    flight('c-night', '2027-06-01T23:50')
    const [trip] = await bookingsForFile(db, TODAY)
    expect(trip.bookings.map(({ id, when }) => [id, when])).toEqual([
      ['c-night', 'Tue 1 Jun, 23:50'],
      ['a-hotel', 'Wed 2 Jun'],
      ['b-late', 'Wed 2 Jun, 18:00'],
    ])
  })
})
