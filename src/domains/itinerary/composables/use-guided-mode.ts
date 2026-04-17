import { computed } from 'vue'
import { usePreferencesStore } from '@/shared/stores/preferences-store'

export function useGuidedMode() {
  const preferences = usePreferencesStore()

  const isGuidedMode = computed(
    () =>
      !preferences.hasCompletedFirstTrip
      || preferences.guidedPlanningEnabled,
  )

  function markFirstTripComplete(): void {
    preferences.setFirstTripCompleted(true)
  }

  return {
    isGuidedMode,
    markFirstTripComplete,
  }
}
