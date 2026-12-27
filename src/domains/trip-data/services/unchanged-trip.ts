import type { ISqliteAdapter, SqliteReader } from '@/shared/db/SqliteAdapter'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { PlainError } from './plain-error'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'

/**
 * Compares the trip of the preview with the trip that is saved now. Another tab
 * can change the trip while the person reads the preview. The statements would
 * then write to rows that are gone or that belong to another trip.
 */
export const requireUnchanged =
  (preview: FullTrip, message = 'This trip changed. Open the file again.') =>
  async (reader: SqliteReader): Promise<void> => {
    const trips = new TripRepository(reader as ISqliteAdapter)
    const saved = await trips.findWithEverything(preview.trip.id)
    if (JSON.stringify(saved) !== JSON.stringify(preview)) {
      throw new PlainError(message)
    }
  }
