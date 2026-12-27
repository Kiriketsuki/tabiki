import type { SqliteAdapterRow } from '@/shared/db/SqliteAdapter'
import {
  deserializeExtraFields,
  serializeExtraFields,
} from '@/shared/db/extraFields'
import type {
  PersistedBooking,
  PersistedBookingAttachment,
  PersistedBookingItemLink,
} from '@/domains/booking/models/persisted'
import {
  isBookingStatus,
  isBookingType,
  type BookingDetails,
  type BookingType,
} from '@/domains/booking/models/booking-types'

export const BOOKING_KNOWN_KEYS = new Set([
  'id',
  'trip_id',
  'type',
  'status',
  'name',
  'confirmation_code',
  'provider',
  'date_start',
  'date_end',
  'cost_amount',
  'cost_currency',
  'notes',
  'created_at',
  'updated_at',
  // It has a table of its own. See booking-budget.ts.
  'budget',
])

function readBookingDetails(
  type: BookingType,
  extra: Record<string, unknown> | undefined,
): BookingDetails {
  const raw = extra?.['details']
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return { ...(raw as Record<string, unknown>) } as unknown as BookingDetails
  }
  switch (type) {
    case 'flight':
      return {
        airline: '',
        flight_number: '',
        departure_time: '',
        arrival_time: '',
      }
    case 'hotel':
      return {
        property_name: '',
      }
    case 'activity':
      return {
        venue: '',
      }
    case 'restaurant':
      return {
        restaurant_name: '',
        reservation_time: '',
        party_size: 1,
      }
    case 'generic':
    default:
      return { custom_fields: {} }
  }
}

export function bookingToRow(
  entity: PersistedBooking,
): Record<string, unknown> {
  return {
    id: entity.id,
    trip_id: entity.trip_id,
    type: entity.type,
    status: entity.status,
    name: entity.name,
    confirmation_code: entity.confirmation_code ?? null,
    provider: entity.provider ?? null,
    date_start: entity.date_start ?? null,
    date_end: entity.date_end ?? null,
    cost_amount: entity.cost_amount ?? null,
    cost_currency: entity.cost_currency ?? null,
    notes: entity.notes ?? null,
    extra_fields: serializeExtraFields(entity, BOOKING_KNOWN_KEYS, 'booking'),
    created_at: entity.created_at,
    updated_at: entity.updated_at,
  }
}

export function bookingFromRow(row: SqliteAdapterRow): PersistedBooking {
  const extra = deserializeExtraFields(row['extra_fields'] as string | null)
  const type = row['type']
  const status = row['status']

  return {
    ...(extra ?? {}),
    id: row['id'] as string,
    trip_id: row['trip_id'] as string,
    type: isBookingType(type) ? type : 'generic',
    status: isBookingStatus(status) ? status : 'pending',
    name: row['name'] as string,
    confirmation_code: (row['confirmation_code'] as string | null) ?? undefined,
    provider: (row['provider'] as string | null) ?? undefined,
    date_start: (row['date_start'] as string | null) ?? undefined,
    date_end: (row['date_end'] as string | null) ?? undefined,
    cost_amount: (row['cost_amount'] as number | null) ?? undefined,
    cost_currency: (row['cost_currency'] as string | null) ?? undefined,
    notes: (row['notes'] as string | null) ?? undefined,
    details: readBookingDetails(isBookingType(type) ? type : 'generic', extra),
    created_at: row['created_at'] as string,
    updated_at: row['updated_at'] as string,
  }
}

export function bookingItemLinkToRow(
  entity: PersistedBookingItemLink,
): Record<string, unknown> {
  return {
    booking_id: entity.booking_id,
    item_id: entity.item_id,
  }
}

export function bookingItemLinkFromRow(
  row: SqliteAdapterRow,
): PersistedBookingItemLink {
  return {
    booking_id: row['booking_id'] as string,
    item_id: row['item_id'] as string,
  }
}

export function bookingAttachmentToRow(
  entity: PersistedBookingAttachment,
): Record<string, unknown> {
  return {
    id: entity.id,
    booking_id: entity.booking_id,
    kind: entity.kind,
    filename: entity.filename,
    mime_type: entity.mime_type,
    file_path: entity.file_path,
    thumbnail_path: entity.thumbnail_path ?? null,
    size_bytes: entity.size_bytes,
    created_at: entity.created_at,
  }
}

export function bookingAttachmentFromRow(
  row: SqliteAdapterRow,
): PersistedBookingAttachment {
  return {
    id: row['id'] as string,
    booking_id: row['booking_id'] as string,
    kind: row['kind'] as PersistedBookingAttachment['kind'],
    filename: row['filename'] as string,
    mime_type: row['mime_type'] as string,
    file_path: row['file_path'] as string,
    thumbnail_path: (row['thumbnail_path'] as string | null) ?? undefined,
    size_bytes: row['size_bytes'] as number,
    created_at: row['created_at'] as string,
  }
}
