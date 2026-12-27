import type { Item, TripFolder } from '@/lib/trkip-format'

/**
 * Older versions wrote 0, 0 for a place that nobody knows. It lies in the ocean.
 * A file can also have no place at all, whatever its type says.
 */
const isNowhere = (place?: { lat?: number; lng?: number }): boolean =>
  place?.lat === 0 && place.lng === 0

function withKnownPlace(item: Item): Item {
  if (!item.location || !isNowhere(item.location)) return item
  const location = { ...item.location, lat: undefined, lng: undefined }
  return { ...item, location }
}

/**
 * Gives the trip and all its parts their own ids. The planner can open the own link,
 * and two links can hold the same trip, so the ids of the file can exist already.
 */
export function toViewerCopy(folder: TripFolder, tripId: string): TripFolder {
  const { trip, days } = folder
  const own = (id: string): string => `${tripId}-${id}`
  // An import finds the day of a pin by "<slug>/<date>".
  const dayOf = (id: string): string =>
    id.startsWith(`${trip.slug}/`) ? tripId + id.slice(trip.slug.length) : id

  return {
    trip: {
      ...trip,
      slug: tripId,
      bookings: trip.bookings?.map((booking) => ({
        ...booking,
        id: own(booking.id),
        ...(booking.item_ids ? { item_ids: booking.item_ids.map(own) } : {}),
      })),
      ...(trip.map
        ? {
            map: {
              ...trip.map,
              pins: trip.map.pins
                .filter(({ location }) => !isNowhere(location))
                .map((pin) => ({
                  ...pin,
                  id: own(pin.id),
                  trip_id: tripId,
                  day_id: pin.day_id === null ? null : dayOf(pin.day_id),
                  // It holds addresses of photos, and a shared copy never has it.
                  poi_data: null,
                })),
            },
          }
        : {}),
    },
    days: days.map((day) => ({
      ...day,
      trip: tripId,
      items: day.items.map((item) => ({
        ...withKnownPlace(item),
        id: own(item.id),
      })),
    })),
  }
}
