import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { ImportService } from '@/domains/trip-data/services/import-service'
import { twoCodes } from '../../helpers/import-values'
import { same } from './compare'

const sample = import.meta.glob<string>(
  '../../fixtures/portugal-sample/*.trkip',
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
)

const TRIP = 'rule-import-values'

/** The phone can already hold the sample trip from the browser. */
export async function checkImportedValues(db: ISqliteAdapter) {
  const files = new Map<string, string>()
  for (const [path, text] of Object.entries(sample)) {
    const name = path.slice(path.lastIndexOf('/') + 1)
    // The slug gives each day its ID. Prefix the bookings, stops and links too.
    const copy = text
      .replaceAll('portugal-sample', TRIP)
      .replace(/^(  - id: |      - )/gm, '$1rule-')
    files.set(name, twoCodes(name, copy))
  }
  const service = new ImportService(
    db,
    () => Promise.resolve(null),
    () => Promise.resolve(false),
  )
  // A previous check can stop before the end. The foreign keys clear the children.
  const removeCopy = () => db.execute('DELETE FROM trips WHERE id = ?', [TRIP])
  await removeCopy()
  try {
    const result = await service.importTrip(files)
    same(result.status, 'success')
    same(
      result.warnings.map(({ file, line }) => [file, line]),
      [['trip.trkip', 28]],
    )
    const [flight] = await db.execute(
      "SELECT confirmation_code, cost_amount FROM bookings WHERE trip_id = ? AND id = 'rule-sample-flight-out'",
      [TRIP],
    )
    same(flight.confirmation_code, 'ABC, DEF')
    same(flight.cost_amount, null)
  } finally {
    await removeCopy()
  }
}
