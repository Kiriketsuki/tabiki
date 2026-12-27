import type { Router } from 'vue-router'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { useActiveTripStore } from './stores/active-trip-store'
import { isNewVisit, rememberVisit } from './visit'

/**
 * Opens Today before the app shows its first page. A person who follows a link
 * to another page stays on that page.
 */
export async function openOnToday(
  router: Router,
  db: ISqliteAdapter,
): Promise<void> {
  const activeTrip = useActiveTripStore()
  await activeTrip.refresh(db)
  await router.isReady()
  const openedTheApp = router.currentRoute.value.name === 'trips'
  if (activeTrip.slug && openedTheApp && isNewVisit()) {
    await router.replace({ name: 'today', params: { slug: activeTrip.slug } })
  }
  rememberVisit()
}
