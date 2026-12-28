import { TRIP_NOT_FOUND } from '../missing-trip'
import {
  isFollowedTripId,
  NO_CURRENCY,
} from '@/domains/sharing/models/followed-trip'
import { plainReason } from '@/domains/trip-data/services/plain-error'
import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import { logger } from '@/shared/logger'
import type {
  FullTrip,
  PersistedTrip,
  PersistedDay,
  PersistedDestination,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type {
  PersistedBooking,
  PersistedBookingAttachment,
  PersistedBookingItemLink,
} from '@/domains/booking/models/persisted'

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

  const pins = computed(() => fullTrip.value?.pins ?? [])

  const bookings = computed<readonly PersistedBooking[]>(
    () => fullTrip.value?.bookings ?? [],
  )

  const bookingLinks = computed<readonly PersistedBookingItemLink[]>(
    () => fullTrip.value?.booking_links ?? [],
  )

  const bookingAttachments = computed<readonly PersistedBookingAttachment[]>(
    () => fullTrip.value?.booking_attachments ?? [],
  )

  const tags = computed<readonly string[]>(() => fullTrip.value?.tags ?? [])

  const isLoaded = computed(() => fullTrip.value !== null)

  /** A trip from a link belongs to another person. */
  const readOnly = computed(() => isFollowedTripId(trip.value?.id ?? ''))

  /** The planner left the costs out, so an amount would show a wrong zero. */
  const hasCosts = computed(() => trip.value?.home_currency !== NO_CURRENCY)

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

  const bookingLinksByItemId = computed<
    ReadonlyMap<string, readonly PersistedBookingItemLink[]>
  >(() => {
    const map = new Map<string, PersistedBookingItemLink[]>()
    for (const link of bookingLinks.value) {
      const existing = map.get(link.item_id)
      if (existing) {
        existing.push(link)
      } else {
        map.set(link.item_id, [link])
      }
    }
    return map
  })

  const bookingLinksByBookingId = computed<
    ReadonlyMap<string, readonly PersistedBookingItemLink[]>
  >(() => {
    const map = new Map<string, PersistedBookingItemLink[]>()
    for (const link of bookingLinks.value) {
      const existing = map.get(link.booking_id)
      if (existing) {
        existing.push(link)
      } else {
        map.set(link.booking_id, [link])
      }
    }
    return map
  })

  const bookingAttachmentsByBookingId = computed<
    ReadonlyMap<string, readonly PersistedBookingAttachment[]>
  >(() => {
    const map = new Map<string, PersistedBookingAttachment[]>()
    for (const attachment of bookingAttachments.value) {
      const existing = map.get(attachment.booking_id)
      if (existing) {
        existing.push(attachment)
      } else {
        map.set(attachment.booking_id, [attachment])
      }
    }
    return map
  })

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
        fullTrip.value = null
        error.value = TRIP_NOT_FOUND
        return
      }
      fullTrip.value = result
    } catch (e: unknown) {
      error.value = 'Tabiki could not open the trip'
      logger.error('[trip-context] load failed', e)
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

  async function patchTrip(
    patch: Partial<Pick<PersistedTrip, 'name' | 'start_date' | 'end_date'>>,
    updateFn: (entity: PersistedTrip) => Promise<PersistedTrip>,
  ): Promise<void> {
    if (!fullTrip.value) return

    error.value = null
    try {
      const updatedTrip: PersistedTrip = { ...fullTrip.value.trip, ...patch }
      const result = await updateFn(updatedTrip)
      fullTrip.value = { ...fullTrip.value, trip: result }
    } catch (e: unknown) {
      error.value = plainReason(e, 'Tabiki could not save the trip. Try again.')
      throw e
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
    pins,
    bookings,
    bookingLinks,
    bookingAttachments,
    tags,
    isLoaded,
    readOnly,
    hasCosts,
    itemsByDayId,
    bookingLinksByItemId,
    bookingLinksByBookingId,
    bookingAttachmentsByBookingId,
    loadTrip,
    patchTrip,
    refresh,
    clear,
  }
})
