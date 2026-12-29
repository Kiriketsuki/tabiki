import { inject, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { useActiveTripStore } from '../stores/active-trip-store'
import { useTestDayStore } from '../stores/test-day-store'
import { guessTodayTab } from '../today-tab'
import { isNewVisit, rememberVisit } from '../visit'

/** A page or a dialog where the person can lose what they typed. */
const OPEN_FORM = 'form, textarea, [role="dialog"], dialog[open]'

const FIRST_READ_AFTER_MS = 1000

/**
 * Keeps the Today tab right while the app is open, and opens Today when the
 * person comes back after a long time. Only the frame of the app uses it.
 * The answer is the trip of the tab. Nobody may see an entry of the bar move, so a
 * new answer waits for the next page.
 */
export function useActiveTrip(): Readonly<Ref<string | undefined>> {
  const db = inject(DB_KEY, undefined)
  const route = useRoute()
  const router = useRouter()
  const activeTrip = useActiveTripStore()
  const testDay = useTestDayStore()
  const guess = guessTodayTab(testDay.test?.tripId)
  const tab = ref(activeTrip.isKnown ? activeTrip.slug : guess.slug)
  let firstRead: ReturnType<typeof setTimeout> | undefined

  async function refreshTab(db: ISqliteAdapter): Promise<void> {
    // With a saved list, the first read updates only the store.
    // Do not let it replace a read that also updates the tab.
    clearTimeout(firstRead)
    await activeTrip.refresh(db)
    tab.value = activeTrip.slug
  }

  async function comeBack(): Promise<void> {
    const wasAway = isNewVisit()
    rememberVisit()
    if (db) await refreshTab(db)
    const { slug } = activeTrip
    const isBusy =
      route.name === 'today' ||
      route.name === 'import' ||
      document.querySelector(OPEN_FORM) !== null
    if (wasAway && slug && !isBusy) {
      await router.push({ name: 'today', params: { slug } })
    }
  }
  function onVisibility(): void {
    if (document.visibilityState === 'visible') void comeBack()
    else rememberVisit()
  }

  // An import or a new date on the trip page can start or end the period. A test
  // day does the same at once.
  watch(
    () => [route.path, testDay.test],
    () => db && void refreshTab(db),
  )
  // The first page reads its own data first. All reads share one queue.
  onMounted(() => {
    firstRead = setTimeout(() => {
      if (!db) return
      void (guess.isKnown ? activeTrip.refresh(db) : refreshTab(db))
    }, FIRST_READ_AFTER_MS)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', rememberVisit)
  })
  onUnmounted(() => {
    clearTimeout(firstRead)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pagehide', rememberVisit)
  })
  return tab
}
