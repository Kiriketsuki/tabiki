import type { Trip, TripFolder } from '@/lib/trkip-format'
import type { MappedEntities } from '@/domains/trip-data/types/import-types'
import { mapTrip } from './trip-mapper'
import { mapDestination } from './dest-mapper'
import { mapDay } from './day-mapper'
import { mapItem } from './item-mapper'
import { assignPinDays } from './pin-day'
import { readBudget, readPins } from './readable-blocks'
import {
  mapBooking,
  mapBookingLinks,
  mapBookingAttachments,
} from './booking-mapper'
import { mapBudget } from '@/domains/budget/mappers/budget-mapper'
import { MapExportService } from '@/domains/map/services/MapExportService'

const mapExportService = new MapExportService()

export function extractTags(trip: Trip): string[] {
  const tags = (trip as Record<string, unknown>)['tags']
  if (Array.isArray(tags) && tags.every((t) => typeof t === 'string')) {
    return tags
  }
  return []
}

export function mapTripFolder(folder: TripFolder, now: string): MappedEntities {
  const trip = mapTrip(folder.trip, now)
  const sourceBookings = folder.trip.bookings ?? []
  const destinations = folder.trip.destinations.map((dest, i) =>
    mapDestination(dest, trip.slug, i),
  )

  const days: MappedEntities['days'][number][] = []
  const items: MappedEntities['items'][number][] = []

  for (const day of folder.days) {
    const mappedDay = mapDay(day, trip.slug)
    days.push(mappedDay)
    for (let i = 0; i < day.items.length; i++) {
      items.push(mapItem(day.items[i], mappedDay.id, i))
    }
  }

  const bookings = sourceBookings.map((booking) =>
    mapBooking(booking, trip.slug, now),
  )
  // The database refuses a link to a stop that does not exist, and the whole
  // import would fail. validateForImport warns about these links.
  const itemIds = new Set(items.map((item) => item.id))
  const booking_links = bookings
    .flatMap((booking, index) =>
      mapBookingLinks(booking.id, sourceBookings[index]?.item_ids),
    )
    .filter((link) => itemIds.has(link.item_id))
  const booking_attachments = bookings.flatMap((booking, index) =>
    mapBookingAttachments(booking.id, sourceBookings[index]?.attachments),
  )

  const tags = extractTags(folder.trip)
  const map = folder.trip.map
  const pins = assignPinDays(
    mapExportService.mapBlockToPins(
      { pins: readPins(map).pins, tile_regions: [], poi_cache: {} },
      trip.slug,
    ),
    days,
    trip.slug,
  )

  const { budget: budgetSource } = readBudget(folder.trip.budget)
  const budget = budgetSource
    ? mapBudget(budgetSource, trip.slug, now)
    : undefined

  return {
    trip,
    destinations,
    days,
    items,
    bookings,
    booking_links,
    booking_attachments,
    pins,
    tags,
    map,
    ...(budget ?? {}),
  }
}

export { mapTrip } from './trip-mapper'
export { mapDestination } from './dest-mapper'
export { mapDay } from './day-mapper'
export { mapItem } from './item-mapper'
