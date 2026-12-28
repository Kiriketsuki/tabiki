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

/** This check runs on the web database and both phone apps. */
export async function checkImportedValues(db: ISqliteAdapter) {
  const files = new Map<string, string>()
  for (const [path, text] of Object.entries(sample)) {
    const name = path.slice(path.lastIndexOf('/') + 1)
    files.set(name, twoCodes(name, text))
  }
  const service = new ImportService(
    db,
    () => Promise.resolve(null),
    () => Promise.resolve(false),
  )
  const result = await service.importTrip(files)
  same(result.status, 'success')
  same(
    result.warnings.map(({ file, line }) => [file, line]),
    [['trip.trkip', 28]],
  )
  const [flight] = await db.execute(
    "SELECT confirmation_code, cost_amount FROM bookings WHERE id = 'sample-flight-out'",
  )
  same(flight.confirmation_code, 'ABC, DEF')
  same(flight.cost_amount, null)
}
