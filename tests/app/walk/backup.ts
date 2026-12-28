import { readFileSync } from 'node:fs'
import { sampleDevice } from '../../helpers/backup-device'

const TICKET = 'tests/fixtures/UniJIS-UTF16-H.pdf'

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
