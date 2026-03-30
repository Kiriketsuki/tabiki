import type { Destination } from '@/lib/trkip-format'
import type { PersistedDestination } from '@/domains/trip/models/persisted'
import { generateNanoid } from '@/lib/trkip-format'

export function mapDestination(
  dest: Destination,
  tripSlug: string,
  sortOrder: number,
): PersistedDestination {
  const { name, lat, lng, country, ...rest } = dest
  return {
    ...rest,
    id: generateNanoid(),
    trip_id: tripSlug,
    name,
    lat,
    lng,
    country,
    sort_order: sortOrder,
  }
}
