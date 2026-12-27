import { onUnmounted } from 'vue'

/** `removed`: another window took the trip off this phone, for any reason. */
export type FollowedChange = 'updated' | 'stopped' | 'removed'

type Listener = (tripId: string, change: FollowedChange) => void

// A small module on its own, so that a page can listen without the sharing code.
const listeners = new Set<Listener>()

export function tellFollowedChange(
  tripId: string,
  change: FollowedChange,
): void {
  listeners.forEach((listener) => listener(tripId, change))
}

/** Calls the listener while the component is on the screen. */
export function useFollowedChanges(listener: Listener): void {
  listeners.add(listener)
  onUnmounted(() => listeners.delete(listener))
}
