import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { TransitMode } from '@/domains/route/models/persisted'

const CATEGORY_TO_MODE: Record<string, TransitMode> = {
  walk: 'walk',
  taxi: 'drive',
  train: 'transit',
  bus: 'transit',
  flight: 'flight',
}

const NAME_TO_MODE: ReadonlyArray<readonly [RegExp, TransitMode]> = [
  [/\b(walk|walking|stroll|hike)\b/i, 'walk'],
  [/\b(bike|bicycle|cycling|cycle)\b/i, 'cycle'],
  [/\b(uber|lyft|taxi|cab|rental car|drive|driving)\b/i, 'drive'],
  [/\b(shinkansen|train|rail|metro|subway|tram|ferry|bus|coach)\b/i, 'transit'],
  [/\b(flight|plane|airline|airport|air)\b/i, 'flight'],
]

export class TransitClassifier {
  classifyDistance(distanceMeters: number): TransitMode {
    const distanceKm = distanceMeters / 1000

    if (distanceKm < 2) return 'walk'
    if (distanceKm > 500) return 'flight'
    return 'drive'
  }

  inferFromTransportItem(
    item: PersistedItem | null | undefined,
  ): TransitMode | null {
    if (!item || item.type !== 'transport') {
      return null
    }

    const category = item.category?.trim().toLowerCase()
    if (category && category in CATEGORY_TO_MODE) {
      return CATEGORY_TO_MODE[category]
    }

    const haystack = `${item.name} ${item.category ?? ''}`.trim()
    for (const [pattern, mode] of NAME_TO_MODE) {
      if (pattern.test(haystack)) {
        return mode
      }
    }

    return null
  }

  inferFromTransportItems(items: readonly PersistedItem[]): TransitMode | null {
    for (const item of items) {
      const inferred = this.inferFromTransportItem(item)
      if (inferred) {
        return inferred
      }
    }
    return null
  }

  classify(
    distanceMeters: number,
    transportItems: readonly PersistedItem[] = [],
  ): TransitMode {
    return (
      this.inferFromTransportItems(transportItems) ??
      this.classifyDistance(distanceMeters)
    )
  }
}
