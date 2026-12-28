import { inject, ref, type Ref } from 'vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { plainReason } from '@/domains/trip-data/services/plain-error'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import {
  DayRepository,
  type DayWords,
} from '@/domains/trip/repositories/DayRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { storageAdvice } from '@/shared/db/storage-full'
import { logger } from '@/shared/logger'

export interface UseDayWords {
  /** Answers true when both texts are safe. The error holds the reason else. */
  readonly save: (day: PersistedDay, words: DayWords) => Promise<boolean>
  readonly saving: Ref<boolean>
  readonly error: Ref<string | null>
}

/** Saves the name and the note of a day in the same way as an edit of a stop. */
export function useDayWords(): UseDayWords {
  const db = inject(DB_KEY, null)
  const context = useTripContextStore()
  const saving = ref(false)
  const error = ref<string | null>(null)

  async function save(day: PersistedDay, words: DayWords): Promise<boolean> {
    if (saving.value) return false
    saving.value = true
    error.value = null
    try {
      if (!db) throw new Error('Database not available')
      await new DayRepository(db).saveWords(day, words)
      const trips = new TripRepository(db)
      await context.refresh((slug) => trips.findWithEverything(slug))
      return true
    } catch (reason) {
      error.value =
        storageAdvice(reason) ??
        plainReason(reason, 'Tabiki could not save the day. Try again.')
      logger.error('[day-words] save failed', reason)
      return false
    } finally {
      saving.value = false
    }
  }

  return { save, saving, error }
}
