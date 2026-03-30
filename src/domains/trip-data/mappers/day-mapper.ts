import type { Day } from '@/lib/trkip-format'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { generateNanoid } from '@/lib/trkip-format'

export function mapDay(day: Day, tripSlug: string): PersistedDay {
  // Build the persisted day from the format day, stripping format-only fields
  // (type, trip slug ref, items) that don't exist on PersistedDay.
  // Extra fields from the index signature pass through via explicit construction.
  const knownFormatKeys = new Set([
    'type',
    'trip',
    'items',
    'format_version',
    'date',
    'day_number',
    'title',
    'cities',
    'body',
  ])
  const extra: Record<string, unknown> = {}
  for (const key of Object.keys(day)) {
    if (!knownFormatKeys.has(key)) {
      extra[key] = (day as Record<string, unknown>)[key]
    }
  }
  return {
    ...extra,
    id: `${tripSlug}/${day.date}-${generateNanoid()}`,
    trip_id: tripSlug,
    format_version: day.format_version,
    date: day.date,
    day_number: day.day_number,
    title: day.title,
    cities: day.cities,
    body: day.body,
  }
}
