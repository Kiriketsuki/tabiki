import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { Location } from '@/lib/trkip-format/types/day'
import type { Coordinates } from '@/domains/route/services/HaversineService'
import { OrsClient } from '@/domains/route/services/OrsClient'

export class GeocodingService {
  constructor(
    private readonly orsClient: Pick<
      OrsClient,
      'geocodeSearch'
    > = new OrsClient(),
  ) {}

  buildQuery(item: PersistedItem): string | null {
    const locationName = item.location?.name?.trim()
    const locationAddress = item.location?.address?.trim()

    if (locationName && locationAddress) {
      return `${locationName}, ${locationAddress}`
    }
    if (locationAddress) {
      return locationAddress
    }
    if (locationName) {
      return locationName
    }
    // Don't fall back to item.name alone — queries like "Lunch" or "Rest"
    // produce garbage geocoding results and waste API quota.
    return null
  }

  hasLocationData(item: PersistedItem): boolean {
    const locationName = item.location?.name?.trim()
    const locationAddress = item.location?.address?.trim()
    return !!(locationName || locationAddress)
  }

  needsGeocoding(item: PersistedItem): boolean {
    const lat = item.location?.lat
    const lng = item.location?.lng
    return lat == null || lng == null || !isFinite(lat) || !isFinite(lng)
  }

  async geocodeItem(
    item: PersistedItem,
    focus?: Coordinates,
  ): Promise<Location | null> {
    const query = this.buildQuery(item)
    if (!query) {
      return null
    }

    const result = await this.orsClient.geocodeSearch(query, focus)
    if (!result) {
      return null
    }

    return {
      name: item.location?.name || result.name,
      address: item.location?.address || result.address,
      lat: result.lat,
      lng: result.lng,
      place_id: result.place_id ?? item.location?.place_id,
    }
  }
}
