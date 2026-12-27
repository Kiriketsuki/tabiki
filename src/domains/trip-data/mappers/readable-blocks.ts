import type { MapPin } from '@/lib/trkip-format/types/common'
import type { TrkipBudgetPlan } from '@/lib/trkip-format/types/budget'
import { isBudgetCategory } from '@/domains/budget/models/budget-types'

// The parser does not check the budget and the map of a trip file. One bad entry
// would stop the whole import, so these functions leave it out and count it.

const PIN_SOURCES: readonly unknown[] = ['user', 'poi', 'itinerary']

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const listOf = (block: unknown, key: string): readonly unknown[] => {
  const list = isRecord(block) ? block[key] : undefined
  return Array.isArray(list) ? list : []
}

function isPin(value: unknown): value is MapPin {
  if (!isRecord(value) || !isRecord(value['location'])) return false
  const { lat, lng } = value['location']
  return (
    typeof value['id'] === 'string' &&
    PIN_SOURCES.includes(value['source']) &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  )
}

export function readPins(map: unknown): { pins: MapPin[]; skipped: number } {
  const source = listOf(map, 'pins')
  // The last pin with an ID wins.
  const byId = new Map(source.filter(isPin).map((pin) => [pin.id, pin]))
  const pins = [...byId.values()].map((pin) => ({
    ...pin,
    day_id: pin.day_id ?? null,
    sort_order: pin.sort_order ?? null,
    poi_data: Array.isArray(pin.poi_data?.categories) ? pin.poi_data : null,
    created_at: pin.created_at ?? '',
    updated_at: pin.updated_at ?? '',
  }))
  return { pins, skipped: source.length - pins.length }
}

export function readBudget(source: unknown): {
  budget: TrkipBudgetPlan | null
  skipped: number
} {
  if (source === undefined || source === null) {
    return { budget: null, skipped: 0 }
  }
  if (
    !isRecord(source) ||
    !Number.isFinite(source['total_amount']) ||
    typeof source['home_currency'] !== 'string'
  ) {
    return { budget: null, skipped: 1 }
  }
  const entries = listOf(source, 'categories')
  const categories = entries.filter(
    (entry): entry is TrkipBudgetPlan['categories'][number] =>
      isRecord(entry) &&
      isBudgetCategory(entry['category']) &&
      Number.isFinite(entry['allocated_amount']),
  )
  return {
    budget: {
      home_currency: source['home_currency'],
      total_amount: Number(source['total_amount']),
      categories,
    },
    skipped: entries.length - categories.length,
  }
}
