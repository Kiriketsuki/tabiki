import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { isMaybeOpen } from './models/planned-share'
import { readShareConfig } from './share-config'

export interface LinkOfTrip {
  /** Starts the stop. Call it after the delete of the trip. */
  end(): void
}

/** Returns null when the group has no link for this trip. */
export async function linkOfTrip(
  db: ISqliteAdapter,
  tripId: string,
): Promise<LinkOfTrip | null> {
  if (!readShareConfig()) return null
  // The sharing code is large, and most trips have no link.
  const { sharingFor } = await import('./sharing')
  const publisher = sharingFor(db)?.publisher
  const share = await publisher?.find(tripId)
  if (!publisher || !share || !isMaybeOpen(share)) return null
  return {
    end() {
      // Without a signal, the app tries again until the server confirms the stop.
      publisher.endLinkOf(tripId).catch((error: unknown) => {
        console.error('Tabiki could not stop the link of a deleted trip', error)
      })
    },
  }
}
