import { compareStops } from '@/domains/today/time-zones'
import type { PersistedItem } from '../models/persisted'

/** The map numbers the stops of a day in this order, so the list must too. */
export function stopsInOrder(
  items: readonly PersistedItem[],
): readonly PersistedItem[] {
  return items.slice().sort(compareStops)
}
