import { reverseMapBookingBudget } from '@/domains/budget/mappers/booking-budget'
import { noteLines } from '@/shared/note-lines'
import type { PersistedBookingBudgetOverride } from '@/domains/budget/models/persisted'
import type {
  Booking,
  BookingAttachment,
} from '@/lib/trkip-format/types/booking'
import type {
  PersistedBooking,
  PersistedBookingAttachment,
  PersistedBookingItemLink,
  PersistedBooking as PersistedBookingEntity,
} from '@/domains/booking/models/persisted'

export function mapBooking(
  booking: Booking,
  tripSlug: string,
  now: string,
): PersistedBooking {
  // The budget choice has a table of its own.
  const { item_ids, attachments, budget, trip_id: _tripId, ...rest } = booking
  void item_ids
  void attachments
  void budget
  void _tripId
  return {
    ...rest,
    id: booking.id,
    trip_id: tripSlug,
    type: booking.type,
    status: booking.status ?? 'pending',
    name: booking.name,
    confirmation_code: booking.confirmation_code,
    provider: booking.provider,
    date_start: booking.date_start,
    date_end: booking.date_end,
    cost_amount: booking.cost_amount,
    cost_currency: booking.cost_currency,
    notes:
      booking.notes == null ? booking.notes : noteLines(booking.notes).text,
    details: booking.details,
    created_at: booking.created_at ?? now,
    updated_at: booking.updated_at ?? now,
  }
}

export function mapBookingLinks(
  bookingId: string,
  itemIds: readonly string[] | undefined,
): readonly PersistedBookingItemLink[] {
  if (!itemIds || itemIds.length === 0) return []
  return itemIds.map((itemId) => ({
    booking_id: bookingId,
    item_id: itemId,
  }))
}

export function mapBookingAttachments(
  bookingId: string,
  attachments: readonly BookingAttachment[] | undefined,
): readonly PersistedBookingAttachment[] {
  if (!attachments || attachments.length === 0) return []
  return attachments.map((attachment) => ({
    id: attachment.id,
    booking_id: bookingId,
    kind: attachment.kind,
    filename: attachment.filename,
    mime_type: attachment.mime_type,
    file_path: attachment.file_path,
    thumbnail_path: attachment.thumbnail_path,
    size_bytes: attachment.size_bytes,
    created_at: attachment.created_at ?? new Date().toISOString(),
  }))
}

export function reverseMapBooking(
  booking: PersistedBookingEntity,
  links: readonly PersistedBookingItemLink[],
  attachments: readonly PersistedBookingAttachment[],
  budgetChoice?: PersistedBookingBudgetOverride,
): Booking {
  const itemIds = links.map((link) => link.item_id)
  const bookingAttachments = attachments.map(
    ({ booking_id: _bookingId, ...attachment }) => attachment,
  )
  // An older version of the app saved the choice of a file as an unknown field.
  // Only the table counts, so that old copy stays out.
  const { trip_id: _tripId, budget: _budget, ...rest } = booking
  void _tripId
  void _budget

  return {
    ...rest,
    id: booking.id,
    type: booking.type,
    status: booking.status,
    name: booking.name,
    confirmation_code: booking.confirmation_code,
    provider: booking.provider,
    date_start: booking.date_start,
    date_end: booking.date_end,
    cost_amount: booking.cost_amount,
    cost_currency: booking.cost_currency,
    notes: booking.notes,
    details: booking.details,
    item_ids: itemIds.length > 0 ? itemIds : undefined,
    attachments: bookingAttachments.length > 0 ? bookingAttachments : undefined,
    ...(budgetChoice ? { budget: reverseMapBookingBudget(budgetChoice) } : {}),
    created_at: booking.created_at,
    updated_at: booking.updated_at,
  }
}
