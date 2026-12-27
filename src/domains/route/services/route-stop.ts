import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { TransitClassifier } from './TransitClassifier'

const classifier = new TransitClassifier()

// The map and an import must agree on when to ask for directions again.
// A transport name matters only if it changes the inferred travel mode.
export function routeStop(item: PersistedItem) {
  const { id, type, location } = item
  return [
    id,
    type,
    classifier.inferFromTransportItem(item),
    location?.name ?? null,
    location?.address ?? null,
    location?.lat ?? null,
    location?.lng ?? null,
    location?.place_id ?? null,
  ]
}
