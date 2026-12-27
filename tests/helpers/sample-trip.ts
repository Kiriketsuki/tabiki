import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mapTripFolder } from '@/domains/trip-data/mappers/type-mapper'
import type { TodayTrip } from '@/domains/today/timeline'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { parseFolder } from '@/lib/trkip-format'

const SAMPLE_DIR = 'tests/fixtures/portugal-sample'

/** The Portugal sample as the app holds it after an import. */
export function sampleTrip(): TodayTrip {
  const files = readdirSync(SAMPLE_DIR)
    .filter((name) => name.endsWith('.trkip'))
    .map((name): [string, string] => [
      name,
      readFileSync(join(SAMPLE_DIR, name), 'utf8'),
    ])
  const { data } = parseFolder(new Map(files))
  if (!data) throw new Error('The sample trip does not parse.')
  return mapTripFolder(data, '2027-01-01T00:00:00.000Z')
}

export function changeItem(
  trip: TodayTrip,
  id: string,
  change: Partial<PersistedItem>,
): TodayTrip {
  if (!trip.items.some((item) => item.id === id)) {
    throw new Error(`The trip has no stop ${id}.`)
  }
  return {
    ...trip,
    items: trip.items.map((item) =>
      item.id === id ? { ...item, ...change } : item,
    ),
  }
}

export function removeItems(
  trip: TodayTrip,
  ids: readonly string[],
): TodayTrip {
  return {
    ...trip,
    items: trip.items.filter((item) => !ids.includes(item.id)),
  }
}

export function itemsOfDay(trip: TodayTrip, date: string): string[] {
  const day = trip.days.find((candidate) => candidate.date === date)
  return trip.items
    .filter((item) => item.day_id === day?.id)
    .map((item) => item.id)
}
