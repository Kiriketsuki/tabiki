import { inject, onMounted, shallowRef } from 'vue'
import type { ShallowRef } from 'vue'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { logger } from '@/shared/logger'

export type SavedTrip =
  | { readonly status: 'loading' | 'missing' | 'failed' }
  | { readonly status: 'ready'; readonly trip: FullTrip }

/** Reads the trip once from the database of this device. */
export function useSavedTrip(slug: string): Readonly<ShallowRef<SavedTrip>> {
  const db = inject(DB_KEY, undefined)
  const saved = shallowRef<SavedTrip>({ status: 'loading' })

  onMounted(async () => {
    if (!db) {
      saved.value = { status: 'failed' }
      return
    }
    try {
      const trip = await new TripRepository(db).findWithEverything(slug)
      saved.value = trip ? { status: 'ready', trip } : { status: 'missing' }
    } catch (error) {
      logger.error('[today] the trip did not load', error)
      saved.value = { status: 'failed' }
    }
  })
  return saved
}
