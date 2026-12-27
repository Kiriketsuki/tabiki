import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  bookingItemLinkToRow,
  bookingToRow,
} from '@/domains/booking/mappers/row-fns'
import {
  dayToRow,
  destToRow,
  itemToRow,
  tripToRow,
} from '@/domains/trip-data/mappers/row-fns'
import { mapTripFolder } from '@/domains/trip-data/mappers/type-mapper'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import type { TodayTrip } from '@/domains/today/timeline'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { parseFolder } from '@/lib/trkip-format'
import type { SeedData } from './seeded-db'

const SAMPLE_DIR = 'tests/fixtures/portugal-sample'

/** The Portugal sample as the app holds it after an import. */
export function sampleTrip(): MappedEntities {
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

export function changeItem<Trip extends TodayTrip>(
  trip: Trip,
  id: string,
  change: Partial<PersistedItem>,
): Trip {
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

export function removeItems<Trip extends TodayTrip>(
  trip: Trip,
  ids: readonly string[],
): Trip {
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

/** The rows of the trip for a browser test with the seeded database. */
export function seedOf(trip: MappedEntities): Partial<SeedData> {
  return {
    trips: [tripToRow(trip.trip)],
    destinations: trip.destinations.map(destToRow),
    days: trip.days.map(dayToRow),
    items: trip.items.map(itemToRow),
    bookings: trip.bookings.map(bookingToRow),
    booking_item_links: trip.booking_links.map(bookingItemLinkToRow),
  }
}

export function withNotes(
  trip: MappedEntities,
  date: string,
  body: string,
): MappedEntities {
  return {
    ...trip,
    days: trip.days.map((day) => (day.date === date ? { ...day, body } : day)),
  }
}
