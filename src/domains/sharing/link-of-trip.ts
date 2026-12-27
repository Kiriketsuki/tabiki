import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { isMaybeOpen } from './models/planned-share'
import { readShareConfig } from './share-config'

export interface LinkOfTrip {
  /**
   * The address of the planner who must sign in before the link can end. Null when
   * this person is signed in. A deleted trip has no share screen for a sign-in.
   */
  readonly waitsForSignIn: string | null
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
  const sharing = sharingFor(db)
  const share = await sharing?.publisher.find(tripId)
  if (!sharing || !share || !isMaybeOpen(share)) return null
  const { publisher, sessions } = sharing
  const { planner } = share
  const isSignedIn = sessions.load()?.plannerId === planner?.id
  return {
    waitsForSignIn: isSignedIn ? null : (planner?.email ?? 'the planner'),
    end() {
      // Without a signal, the app tries again until the server confirms the stop.
      publisher.endLinkOf(tripId).catch((error: unknown) => {
        console.error('Tabiki could not stop the link of a deleted trip', error)
      })
    },
  }
}
