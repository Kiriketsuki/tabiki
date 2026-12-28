import { onUnmounted, ref, watch } from 'vue'
import type { FullTrip } from '@/domains/trip/models/persisted'
import {
  shareStatusOf,
  type ShareStatus,
} from '@/domains/sharing/services/share-status'
import type { Sharing } from '@/domains/sharing/sharing'

/**
 * What this phone knows about the link of a trip. It asks the server for nothing.
 * `isWaitingForThis` tells if the publish that waits holds the trip as it is now.
 */
export function useShareStatus(sharing: Sharing | null, trip: () => FullTrip) {
  const status = ref<ShareStatus>()
  const isWaitingForThis = ref(false)

  let latest = 0
  async function read(): Promise<void> {
    if (!sharing) return
    const { publisher } = sharing
    const current = trip()
    const mine = ++latest
    const share = await publisher.find(current.trip.id)
    const hasChanges =
      share !== null && (await publisher.hasChanges(current, share))
    const isWaiting =
      share !== null && (await publisher.isWaitingFor(current, share))
    // A slow answer for an older trip must not win.
    if (mine !== latest) return
    status.value = shareStatusOf(share, hasChanges)
    isWaitingForThis.value = isWaiting
  }

  const readFor = (tripId: string) => {
    if (tripId === trip().trip.id) void read()
  }
  watch(trip, read, { immediate: true })
  const stops = sharing
    ? [sharing.publisher.onResult(readFor), sharing.windows.listen(readFor)]
    : []
  onUnmounted(() => stops.forEach((stop) => stop()))
  return { status, isWaitingForThis, read }
}
