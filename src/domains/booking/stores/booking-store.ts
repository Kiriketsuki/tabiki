import { computed, hasInjectionContext, inject, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { defineStore } from 'pinia'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import {
  DB_KEY,
  FIND_EXISTING_TRIP_KEY,
} from '@/domains/trip-data/injection-keys'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type {
  PersistedBooking,
  PersistedBookingAttachment,
} from '@/domains/booking/models/persisted'
import type {
  BookingStatus,
  BookingType,
} from '@/domains/booking/models/booking-types'
import { canTransitionBookingStatus } from '@/domains/booking/models/booking-types'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { BookingRepository } from '@/domains/booking/repositories/BookingRepository'
import { BookingItemLinkRepository } from '@/domains/booking/repositories/BookingItemLinkRepository'
import { BookingAttachmentRepository } from '@/domains/booking/repositories/BookingAttachmentRepository'
import {
  BookingService,
  type BookingWriteInput,
} from '@/domains/booking/services/BookingService'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'

export interface BookingStoreApi {
  readonly bookings: ComputedRef<readonly PersistedBooking[]>
  readonly filteredBookings: ComputedRef<readonly PersistedBooking[]>
  readonly typeFilter: Ref<BookingType | 'all'>
  readonly statusFilter: Ref<BookingStatus | 'all'>
  readonly loading: Ref<boolean>
  readonly error: Ref<string | null>
  setTypeFilter(filter: BookingType | 'all'): void
  setStatusFilter(filter: BookingStatus | 'all'): void
  createBooking(
    input: BookingWriteInput,
    linkedItemIds?: readonly string[],
  ): Promise<PersistedBooking>
  updateBooking(
    input: PersistedBooking,
    linkedItemIds?: readonly string[],
  ): Promise<PersistedBooking>
  deleteBooking(bookingId: string): Promise<void>
  replaceLinkedItems(
    bookingId: string,
    itemIds: readonly string[],
  ): Promise<void>
  addAttachment(
    bookingId: string,
    kind: PersistedBookingAttachment['kind'],
    file: File,
  ): Promise<PersistedBookingAttachment>
  deleteAttachment(attachmentId: string): Promise<void>
  getLinkedItemIds(bookingId: string): readonly string[]
  getAttachments(bookingId: string): readonly PersistedBookingAttachment[]
  hasLinkedBookings(itemId: string): boolean
  allowedStatuses(current: BookingStatus): readonly BookingStatus[]
}

export interface BookingStoreDependencies {
  readonly db?: ISqliteAdapter | null
  readonly findTrip?: (
    slug: string,
  ) => Promise<import('@/domains/trip/models/persisted').FullTrip | null>
  readonly service?: BookingService
}

function sortBookings(
  bookings: readonly PersistedBooking[],
): PersistedBooking[] {
  return [...bookings].sort((left, right) => {
    const leftKey = left.date_start ?? left.date_end ?? left.name
    const rightKey = right.date_start ?? right.date_end ?? right.name
    return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0
  })
}

export function createBookingStore(
  deps: BookingStoreDependencies = {},
): BookingStoreApi {
  const context = useTripContextStore()
  const injectedDb =
    deps.db ?? (hasInjectionContext() ? inject(DB_KEY, null) : null)
  const injectedFindTrip =
    deps.findTrip ??
    (hasInjectionContext() ? inject(FIND_EXISTING_TRIP_KEY, null) : null)

  const typeFilter = ref<BookingType | 'all'>('all')
  const statusFilter = ref<BookingStatus | 'all'>('all')
  const loading = ref(false)
  const error = ref<string | null>(null)

  let _service: BookingService | null = null
  let _finder:
    | ((
        slug: string,
      ) => Promise<import('@/domains/trip/models/persisted').FullTrip | null>)
    | null = null
  function resolveService(): BookingService {
    if (deps.service) return deps.service
    if (_service) return _service
    if (!injectedDb) {
      throw new Error('Database not available')
    }

    _service = new BookingService(
      new BookingRepository(injectedDb),
      new BookingItemLinkRepository(injectedDb),
      new BookingAttachmentRepository(injectedDb),
      new AttachmentService(),
    )
    return _service
  }

  function resolveFinder(): (
    slug: string,
  ) => Promise<import('@/domains/trip/models/persisted').FullTrip | null> {
    if (injectedFindTrip) return injectedFindTrip
    if (_finder) return _finder
    if (!injectedDb) {
      throw new Error('Database not available')
    }
    const repo = new TripRepository(injectedDb)
    _finder = (slug) => repo.findWithEverything(slug)
    return _finder
  }

  async function refreshContext(): Promise<void> {
    await context.refresh(resolveFinder())
  }

  const bookings = computed<readonly PersistedBooking[]>(() =>
    sortBookings(context.bookings),
  )

  const filteredBookings = computed<readonly PersistedBooking[]>(() =>
    bookings.value.filter((booking) => {
      const matchesType =
        typeFilter.value === 'all' || booking.type === typeFilter.value
      const matchesStatus =
        statusFilter.value === 'all' || booking.status === statusFilter.value
      return matchesType && matchesStatus
    }),
  )

  function setTypeFilter(filter: BookingType | 'all'): void {
    typeFilter.value = filter
  }

  function setStatusFilter(filter: BookingStatus | 'all'): void {
    statusFilter.value = filter
  }

  async function createBooking(
    input: BookingWriteInput,
    linkedItemIds: readonly string[] = [],
  ): Promise<PersistedBooking> {
    loading.value = true
    error.value = null
    try {
      const created = await resolveService().createBooking(input, linkedItemIds)
      await refreshContext()
      return created
    } catch (reason) {
      error.value =
        reason instanceof Error ? reason.message : 'Failed to create booking'
      throw reason
    } finally {
      loading.value = false
    }
  }

  async function updateBooking(
    input: PersistedBooking,
    linkedItemIds?: readonly string[],
  ): Promise<PersistedBooking> {
    loading.value = true
    error.value = null
    try {
      const updated = await resolveService().updateBooking(input, linkedItemIds)
      await refreshContext()
      return updated
    } catch (reason) {
      error.value =
        reason instanceof Error ? reason.message : 'Failed to update booking'
      throw reason
    } finally {
      loading.value = false
    }
  }

  async function deleteBooking(bookingId: string): Promise<void> {
    loading.value = true
    error.value = null
    try {
      await resolveService().deleteBooking(bookingId)
      await refreshContext()
    } catch (reason) {
      error.value =
        reason instanceof Error ? reason.message : 'Failed to delete booking'
      throw reason
    } finally {
      loading.value = false
    }
  }

  async function replaceLinkedItems(
    bookingId: string,
    itemIds: readonly string[],
  ): Promise<void> {
    loading.value = true
    error.value = null
    try {
      await resolveService().replaceLinkedItems(bookingId, itemIds)
      await refreshContext()
    } catch (reason) {
      error.value =
        reason instanceof Error
          ? reason.message
          : 'Failed to update linked items'
      throw reason
    } finally {
      loading.value = false
    }
  }

  async function addAttachment(
    bookingId: string,
    kind: PersistedBookingAttachment['kind'],
    file: File,
  ): Promise<PersistedBookingAttachment> {
    loading.value = true
    error.value = null
    try {
      const attachment = await resolveService().addAttachment(bookingId, {
        kind,
        file,
      })
      await refreshContext()
      return attachment
    } catch (reason) {
      error.value =
        reason instanceof Error ? reason.message : 'Failed to attach file'
      throw reason
    } finally {
      loading.value = false
    }
  }

  async function deleteAttachment(attachmentId: string): Promise<void> {
    loading.value = true
    error.value = null
    try {
      await resolveService().deleteAttachment(attachmentId)
      await refreshContext()
    } catch (reason) {
      error.value =
        reason instanceof Error ? reason.message : 'Failed to delete attachment'
      throw reason
    } finally {
      loading.value = false
    }
  }

  function getLinkedItemIds(bookingId: string): readonly string[] {
    return (context.bookingLinksByBookingId.get(bookingId) ?? []).map(
      (link) => link.item_id,
    )
  }

  function getAttachments(
    bookingId: string,
  ): readonly PersistedBookingAttachment[] {
    return context.bookingAttachmentsByBookingId.get(bookingId) ?? []
  }

  function hasLinkedBookings(itemId: string): boolean {
    return (context.bookingLinksByItemId.get(itemId)?.length ?? 0) > 0
  }

  function allowedStatuses(current: BookingStatus): readonly BookingStatus[] {
    return (['pending', 'confirmed', 'cancelled'] as const).filter((status) =>
      canTransitionBookingStatus(current, status),
    )
  }

  return {
    bookings,
    filteredBookings,
    typeFilter,
    statusFilter,
    loading,
    error,
    setTypeFilter,
    setStatusFilter,
    createBooking,
    updateBooking,
    deleteBooking,
    replaceLinkedItems,
    addAttachment,
    deleteAttachment,
    getLinkedItemIds,
    getAttachments,
    hasLinkedBookings,
    allowedStatuses,
  }
}

export const useBookingStore = defineStore('booking', () =>
  createBookingStore(),
)
