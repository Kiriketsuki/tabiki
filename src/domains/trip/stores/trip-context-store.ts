import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import type {
  FullTrip,
  PersistedTrip,
  PersistedDay,
  PersistedDestination,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

export const useTripContextStore = defineStore('trip-context', () => {
  // ── State ──────────────────────────────────────────────────────────────

  const fullTrip = ref<FullTrip | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)

  // ── Computed ───────────────────────────────────────────────────────────

  const trip = computed<PersistedTrip | null>(
    () => fullTrip.value?.trip ?? null,
  )

  const days = computed<readonly PersistedDay[]>(
    () => fullTrip.value?.days ?? [],
  )

  const items = computed<readonly PersistedItem[]>(
    () => fullTrip.value?.items ?? [],
  )

  const destinations = computed<readonly PersistedDestination[]>(
    () => fullTrip.value?.destinations ?? [],
  )

  const tags = computed<readonly string[]>(
    () => fullTrip.value?.tags ?? [],
  )

  const isLoaded = computed(() => fullTrip.value !== null)

  const itemsByDayId = computed<ReadonlyMap<string, readonly PersistedItem[]>>(
    () => {
      const map = new Map<string, PersistedItem[]>()
      for (const item of items.value) {
        const existing = map.get(item.day_id)
        if (existing) {
          existing.push(item)
        } else {
          map.set(item.day_id, [item])
        }
      }
      return map
    },
  )

  // ── Actions ────────────────────────────────────────────────────────────

  async function loadTrip(
    slug: string,
    findWithEverything: (slug: string) => Promise<FullTrip | null>,
  ): Promise<void> {
    if (loading.value) return
    loading.value = true
    error.value = null

    try {
      const result = await findWithEverything(slug)
      if (!result) {
        error.value = `Trip "${slug}" not found`
        return
      }
      fullTrip.value = result
    } catch (e: unknown) {
      error.value = e instanceof Error ? e.message : 'Failed to load trip'
    } finally {
      loading.value = false
    }
  }

  async function refresh(
    findWithEverything: (slug: string) => Promise<FullTrip | null>,
  ): Promise<void> {
    const slug = trip.value?.slug
    if (!slug) return

    try {
      const result = await findWithEverything(slug)
      if (result) {
        fullTrip.value = result
      }
    } catch (e: unknown) {
      // Refresh failures are silent — stale data is better than error state.
      // Log in development for observability.
      if (import.meta.env.DEV) {
        console.warn('[trip-context] refresh failed:', e)
      }
    }
  }

  function clear(): void {
    fullTrip.value = null
    loading.value = false
    error.value = null
  }

  return {
    fullTrip: computed(() => fullTrip.value),
    loading: computed(() => loading.value),
    error: computed(() => error.value),
    trip,
    days,
    items,
    destinations,
    tags,
    isLoaded,
    itemsByDayId,
    loadTrip,
    refresh,
    clear,
  }
})
