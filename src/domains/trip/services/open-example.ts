import { useMapCoreStore } from '@/domains/map/stores/use-map-core'
import { forgetTripMap, withMapAccess } from '@/domains/map/services/saved-map'
import { ImportService } from '@/domains/trip-data/services/import-service'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import { EXAMPLE_TRIP_ID, moveExample } from '../example-trip'
import { TripRepository } from '../repositories/TripRepository'

/** The text of the example, by the name of its file. Only this module loads it. */
const FILES = import.meta.glob<string>('../example/*.trkip', {
  query: '?raw',
  import: 'default',
  eager: true,
})

/** Puts the example on this phone. A second tap opens the one that is there. */
export async function addExample(
  db: ISqliteAdapter,
  today: string,
): Promise<void> {
  const trips = new TripRepository(db)
  const isHere = async (id: string) => (await trips.findById(id)) !== null
  if (await isHere(EXAMPLE_TRIP_ID)) return
  const files = new Map(
    Object.entries(FILES).map(([path, text]) => [
      path.slice(path.lastIndexOf('/') + 1),
      moveExample(text, today),
    ]),
  )
  const service = new ImportService(
    db,
    (slug) => trips.findWithEverything(slug),
    isHere,
  )
  const result = await service.importTrip(files)
  if (result.status !== 'success') {
    throw new Error(`The example did not open: ${JSON.stringify(result)}`)
  }
  // The import itself counts as an edit. From here on, only the person edits.
  await db.execute('UPDATE trips SET created_at = updated_at WHERE id = ?', [
    EXAMPLE_TRIP_ID,
  ])
}

export async function removeExample(db: ISqliteAdapter): Promise<void> {
  await withMapAccess(EXAMPLE_TRIP_ID, async () => {
    await new TripRepository(db).delete(EXAMPLE_TRIP_ID)
    usePreferencesStore().forgetTrip(EXAMPLE_TRIP_ID)
    useMapCoreStore().forgetViewport(EXAMPLE_TRIP_ID)
    await forgetTripMap(EXAMPLE_TRIP_ID)
  })
}
