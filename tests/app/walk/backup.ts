import { readFileSync } from 'node:fs'
import { sampleDevice } from '../../helpers/backup-device'

const TICKET = 'tests/fixtures/UniJIS-UTF16-H.pdf'

/** Each trip has a different ticket, picture and booking code. */
export async function twoTrips() {
  const copy = await sampleDevice()
  try {
    copy.sql.exec(`
      UPDATE trips SET name = 'Other sample', start_date = '2028-05-13', end_date = '2028-05-19' WHERE id = 'second';
      INSERT INTO bookings (id, trip_id, type, status, name, confirmation_code, created_at, updated_at)
      VALUES ('other-flight', 'second', 'generic', 'pending', 'Other flight', 'EXAMPLE4', '2027-01-01', '2027-01-01');
      INSERT INTO booking_attachments VALUES ('other-file', 'other-flight', 'document', 'other.pdf',
        'application/pdf', 'other-flight/other.pdf', 'other-flight/small.png', 4, '2027-01-01');`)
    copy.files.set('other-flight/other.pdf', new Blob(['keep']))
    copy.files.set('other-flight/small.png', new Blob(['small']))
    const original = await copy.backup.create()
    // The second copy has the same paths, dates and sizes. Only one trip differs.
    copy.sql.exec(
      "UPDATE bookings SET confirmation_code='EXAMPLE5' WHERE id='other-flight'",
    )
    copy.files.set('other-flight/other.pdf', new Blob(['edit']))
    copy.files.set('other-flight/small.png', new Blob(['photo']))
    return { original, edited: await copy.backup.create() }
  } finally {
    copy.sql.close()
  }
}

/**
 * The made-up trip with a Japanese ticket. It starts in three days, because Tabiki
 * offers to save the map only a short time before a trip.
 */
export async function backupBeforeATrip(): Promise<Uint8Array> {
  const device = await sampleDevice()
  const bytes = new Uint8Array(readFileSync(TICKET))
  device.files.set(
    'sample-flight-out/ticket.pdf',
    new Blob([bytes], { type: 'application/pdf' }),
  )
  device.sql.exec(`
    DELETE FROM trips WHERE id = 'second';
    UPDATE booking_attachments SET size_bytes = ${bytes.length};
    UPDATE days SET date = date('now', '+3 days', '+' || (day_number - 1) || ' days');
    UPDATE trips SET start_date = date('now', '+3 days'),
      end_date = date('now', '+9 days');`)
  return device.backup.create()
}
