import type { Trip } from '@/lib/trkip-format'
import type { PersistedTrip } from '@/domains/trip/models/persisted'
import { readMap } from './readable-blocks'

export function mapTrip(trip: Trip, now: string): PersistedTrip {
  // Build the persisted trip from the format trip, stripping format-only fields
  // (type, destinations) that don't exist on PersistedTrip.
  // Extra fields from the index signature pass through via explicit construction.
  const knownFormatKeys = new Set([
    'type',
    'destinations',
    'bookings',
    'format_version',
    'name',
    'slug',
    'start_date',
    'end_date',
    'home_currency',
    'status',
    'body',
  ])
  const extra: Record<string, unknown> = {}
  for (const key of Object.keys(trip)) {
    if (!knownFormatKeys.has(key)) {
      extra[key] = (trip as Record<string, unknown>)[key]
    }
  }
  // The export and the backup read this block again, so it must be complete.
  if (trip.map) extra['map'] = readMap(trip.map).map
  return {
    ...extra,
    id: trip.slug,
    slug: trip.slug,
    format_version: trip.format_version,
    name: trip.name,
    start_date: trip.start_date,
    end_date: trip.end_date,
    home_currency: trip.home_currency,
    status: trip.status ?? 'planning',
    body: trip.body,
    created_at: now,
    updated_at: now,
  }
}
