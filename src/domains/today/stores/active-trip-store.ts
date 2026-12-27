import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { clock, phoneTimeZone } from '@/shared/clock'
import { logger } from '@/shared/logger'
import { findActiveTrip } from '../active-trip'

/** Knows whether a trip runs now. The tab bar and the start of the app use it. */
export const useActiveTripStore = defineStore('active-trip', () => {
  const slug = ref<string>()

  async function refresh(db: ISqliteAdapter): Promise<void> {
    try {
      slug.value = await findActiveTrip(db, clock.now(), phoneTimeZone())
    } catch (error) {
      // Without this answer, the app still works. Only the Today tab is missing.
      logger.error('[today] the active trip was not found', error)
      slug.value = undefined
    }
  }

  return { slug, refresh }
})
