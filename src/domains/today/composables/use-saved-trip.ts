import { inject, onMounted, shallowRef } from 'vue'
import type { ShallowRef } from 'vue'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useFollowedChanges } from '@/domains/sharing/followed-changes'
import type { FollowedChange } from '@/domains/sharing/followed-changes'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { logger } from '@/shared/logger'

export type SavedTrip =
  | { readonly status: 'loading' | 'missing' | 'failed' }
  /** A shared trip that went away while the page showed it. */
  | { readonly status: Exclude<FollowedChange, 'updated'> }
  | { readonly status: 'ready'; readonly trip: FullTrip }

const isGone = ({ status }: SavedTrip): boolean =>
  status === 'stopped' || status === 'removed'

/** Reads the trip from the database of this device. */
export function useSavedTrip(slug: string): {
  readonly saved: Readonly<ShallowRef<SavedTrip>>
  /** Reads the trip again after a change. A failure keeps the old trip. */
  readonly reload: () => Promise<void>
} {
  const db = inject(DB_KEY, undefined)
  const saved = shallowRef<SavedTrip>({ status: 'loading' })

  async function reload(): Promise<void> {
    if (!db) throw new Error('The database is not open.')
    const trip = await new TripRepository(db).findWithEverything(slug)
    saved.value = trip ? { status: 'ready', trip } : { status: 'missing' }
  }

  const read = async () => {
    try {
      await reload()
    } catch (error) {
      logger.error('[today] the trip did not load', error)
      saved.value = { status: 'failed' }
    }
  }
  onMounted(read)
  useFollowedChanges((tripId, change) => {
    if (tripId !== slug) return
    if (change === 'updated') void read()
    // The first reason stays, because a later check only finds that the trip is gone.
    else if (!isGone(saved.value)) saved.value = { status: change }
  })
  return { saved, reload }
}
