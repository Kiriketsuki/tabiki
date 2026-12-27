import type {
  PersistedTrip,
  PersistedDestination,
  PersistedDay,
} from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { serializeExtraFields } from '@/shared/db/extraFields'

const TRIP_KNOWN_KEYS = new Set([
  'id',
  'slug',
  'type',
  'format_version',
  'name',
  'start_date',
  'end_date',
  'home_currency',
  'status',
  'body',
  'destinations',
  'created_at',
  'updated_at',
  // Older versions saved a second copy of these next to their tables.
  'tags',
  'budget',
])

const DAY_KNOWN_KEYS = new Set([
  'id',
  'trip_id',
  'format_version',
  'date',
  'day_number',
  'title',
  'cities',
  'body',
  'type',
  'trip',
  'items',
])

const DEST_KNOWN_KEYS = new Set([
  'id',
  'trip_id',
  'name',
  'lat',
  'lng',
  'country',
  'sort_order',
])

const ITEM_KNOWN_KEYS = new Set([
  'id',
  'day_id',
  'type',
  'name',
  'time_start',
  'time_end',
  'duration',
  'category',
  'booked',
  'sort_order',
  'location',
  'cost',
])

export function tripToRow(entity: PersistedTrip): Record<string, unknown> {
  return {
    id: entity.slug,
    format_version: entity.format_version,
    name: entity.name,
    start_date: entity.start_date,
    end_date: entity.end_date,
    home_currency: entity.home_currency,
    status: entity.status ?? 'planning',
    body: entity.body,
    extra_fields: serializeExtraFields(entity, TRIP_KNOWN_KEYS, 'trip'),
    created_at: entity.created_at,
    updated_at: entity.updated_at,
  }
}

export function dayToRow(entity: PersistedDay): Record<string, unknown> {
  return {
    id: entity.id,
    trip_id: entity.trip_id,
    format_version: entity.format_version,
    date: entity.date,
    day_number: entity.day_number,
    title: entity.title ?? null,
    cities: entity.cities ? JSON.stringify(entity.cities) : null,
    body: entity.body,
    extra_fields: serializeExtraFields(entity, DAY_KNOWN_KEYS, 'day'),
  }
}

export function destToRow(
  entity: PersistedDestination,
): Record<string, unknown> {
  // An older trip file or backup has 0, 0 for a place that nobody knows.
  const isUnknown = entity.lat === 0 && entity.lng === 0
  return {
    id: entity.id,
    trip_id: entity.trip_id,
    name: entity.name,
    lat: isUnknown ? null : (entity.lat ?? null),
    lng: isUnknown ? null : (entity.lng ?? null),
    country: entity.country ?? null,
    sort_order: entity.sort_order,
    extra_fields: serializeExtraFields(entity, DEST_KNOWN_KEYS, 'destination'),
  }
}

export function itemToRow(entity: PersistedItem): Record<string, unknown> {
  return {
    id: entity.id,
    day_id: entity.day_id,
    type: entity.type,
    name: entity.name,
    time_start: entity.time_start ?? null,
    time_end: entity.time_end ?? null,
    duration: entity.duration ?? null,
    category: entity.category ?? null,
    booked: entity.booked != null ? (entity.booked ? 1 : 0) : null,
    sort_order: entity.sort_order,
    location_name: entity.location?.name ?? null,
    location_address: entity.location?.address ?? null,
    location_lat: entity.location?.lat ?? null,
    location_lng: entity.location?.lng ?? null,
    location_place_id: entity.location?.place_id ?? null,
    cost_amount: entity.cost?.amount ?? null,
    cost_currency: entity.cost?.currency ?? null,
    extra_fields: serializeExtraFields(entity, ITEM_KNOWN_KEYS, 'item'),
  }
}
