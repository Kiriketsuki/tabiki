import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { clock, phoneTimeZone } from '@/shared/clock'
import { logger } from '@/shared/logger'
import { findActiveTrip, findNearTrips } from '../active-trip'

/** Knows whether a trip runs now. The tab bar and the start of the app use it. */
export const useActiveTripStore = defineStore('active-trip', () => {
  const slug = ref<string>()
  let knownKey: string | undefined

  async function refresh(db: ISqliteAdapter): Promise<void> {
    try {
      const now = clock.now()
      const zone = phoneTimeZone()
      const near = await findNearTrips(db, now, zone)
      // Each page change asks. A whole trip takes 0.7 seconds in WebKit.
      if (near.key === knownKey) return
      slug.value = await findActiveTrip(db, near, now, zone)
      knownKey = near.key
    } catch (error) {
      // Without this answer, the app still works. Only the Today tab is missing.
      logger.error('[today] the active trip was not found', error)
      slug.value = undefined
      knownKey = undefined
    }
  }

  return { slug, refresh }
})
