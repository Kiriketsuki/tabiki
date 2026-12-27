import { computed, toValue, type ComputedRef, type MaybeRef } from 'vue'
import type { PinStoreSearchParams } from '@/domains/map/stores/use-pin-store'
import type { OverpassBbox } from '@/domains/map/services/OverpassClient'
import type { PersistedPin } from '@/domains/map/models/persisted'

export interface PoiSearchSubmission {
  readonly query: string
  readonly category: string
}

export interface PoiSearchPinStore {
  readonly poiPins: MaybeRef<readonly PersistedPin[]>
  readonly searching: MaybeRef<boolean>
  readonly error: MaybeRef<string | null>
  readonly hasSearched: MaybeRef<boolean>
  searchPois(params: PinStoreSearchParams): Promise<readonly PersistedPin[]>
  clearPoiSearch(): void
  reportSearchError(message: string): void
}

export interface UsePoiSearchOptions {
  readonly pinStore: PoiSearchPinStore
  readonly tripId: () => string | null
  readonly getBbox: () => OverpassBbox | null
  readonly resolveCategories: (category: string) => readonly string[]
}

export interface UsePoiSearchReturn {
  readonly results: ComputedRef<readonly PersistedPin[]>
  readonly loading: ComputedRef<boolean>
  readonly error: ComputedRef<string | null>
  readonly hasSearched: ComputedRef<boolean>
  run(submission: PoiSearchSubmission): Promise<readonly PersistedPin[]>
  clear(): void
}

export function usePoiSearch(options: UsePoiSearchOptions): UsePoiSearchReturn {
  const { pinStore, tripId, getBbox, resolveCategories } = options

  const results = computed(() => toValue(pinStore.poiPins))
  const loading = computed(() => toValue(pinStore.searching))
  const error = computed(() => toValue(pinStore.error))
  const hasSearched = computed(() => toValue(pinStore.hasSearched))

  async function run(
    submission: PoiSearchSubmission,
  ): Promise<readonly PersistedPin[]> {
    const key = tripId()
    const bbox = getBbox()
    if (!key) return []
    if (!bbox) {
      pinStore.reportSearchError('Map not ready — try again')
      return []
    }

    return pinStore.searchPois({
      tripId: key,
      bbox,
      query: submission.query,
      categories: resolveCategories(submission.category),
      limit: 20,
    })
  }

  function clear(): void {
    pinStore.clearPoiSearch()
  }

  return {
    results,
    loading,
    error,
    hasSearched,
    run,
    clear,
  }
}
