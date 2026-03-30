import type { Item } from '@/lib/trkip-format'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

export function mapItem(
  item: Item,
  dayId: string,
  sortOrder: number,
): PersistedItem {
  const { ...rest } = item
  return {
    ...rest,
    id: item.id,
    day_id: dayId,
    type: item.type,
    name: item.name,
    time_start: item.time_start,
    time_end: item.time_end,
    duration: item.duration,
    location: item.location,
    cost: item.cost,
    category: item.category,
    booked: item.booked,
    sort_order: sortOrder,
  }
}
